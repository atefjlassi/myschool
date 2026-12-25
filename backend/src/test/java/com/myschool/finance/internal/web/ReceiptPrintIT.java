package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.exampleMeans;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.PaymentSchool.payments;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.pdf.PdfLayout;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-105 part D: opening a receipt (AC-47 to AC-52, AC-57 to AC-59, AC-61). What is on the paper: ReceiptPaperTest. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class ReceiptPrintIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;
    private JsonNode payment;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
        payment = ok(school.record(school.request(exampleMeans()), SECRETARY_A1));
    }

    // AC-47, AC-49: the first PDF is the original, whatever the language; never cached; no name in the file name
    @Test
    void print_originalThenDuplicate() {
        arabicName("ألفا");

        MvcTestResult first = print("fr", SECRETARY_A1);
        assertPdf(first, "ORIGINAL");
        assertThat(first.getResponse().getHeader(HttpHeaders.CONTENT_DISPOSITION))
                .isEqualTo("inline; filename=\"recu-2026-2027-00001.pdf\"");
        assertThat(first.getResponse().getHeader(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
        assertThat(PdfLayout.pages(first.getResponse().getContentAsByteArray())).isEqualTo(1);
        assertPdf(print("ar", ACCOUNTANT_A1), "DUPLICATE");
        assertPdf(print("fr", OWNER_A), "DUPLICATE");

        assertThat(school.payment(payment).get("receipt").get("opened").asBoolean())
                .isTrue();
        assertThat(school.count(
                        "SELECT count(*) FROM receipt WHERE first_opened_by = ? AND first_opened_at IS NOT NULL",
                        SECRETARY_A1.id()))
                .isEqualTo(1);
        assertThat(fixture.auditRows("receipt.opened"))
                .hasSize(3)
                .allSatisfy(row -> assertThat(row)
                        .containsEntry("outcome", "ok")
                        .containsEntry("target_type", "PAYMENT")
                        .containsEntry("context_type", "FAMILY")
                        .containsEntry("context_id", school.family));
    }

    // AC-49: two people at the same time: one original
    @Test
    void print_twoAtTheSameTime_oneOriginal() {
        List<CompletableFuture<String>> running = Stream.of(SECRETARY_A1, DIRECTOR_A1, OWNER_A)
                .map(user -> CompletableFuture.supplyAsync(
                        () -> print("fr", user).getResponse().getHeader("X-Receipt-Copy")))
                .toList();

        assertThat(running.stream().map(CompletableFuture::join))
                .containsExactlyInAnyOrder("ORIGINAL", "DUPLICATE", "DUPLICATE");
    }

    // AC-52: no Arabic name of the school: refused, nothing written; the French one works; the name added later stays
    @Test
    void print_arabicNameMissing_thenAdded() {
        assertProblem(print("ar", SECRETARY_A1), HttpStatus.CONFLICT, "receipt.arabicNameMissing");
        assertThat(school.payment(payment).get("receipt").get("opened").asBoolean())
                .isFalse();
        assertThat(addedNames()).isNull();
        assertPdf(print("fr", SECRETARY_A1), "ORIGINAL");

        arabicName("ألفا");
        assertPdf(print("ar", SECRETARY_A1), "DUPLICATE");
        assertThat(addedNames()).contains("\"school:ar\": \"ألفا\"");
        // changed again: the paper keeps the first one
        arabicName("اسم آخر");
        assertPdf(print("ar", SECRETARY_A1), "DUPLICATE");
        assertThat(addedNames()).contains("ألفا").doesNotContain("آخر");
        // even when it is removed
        arabicName(null);
        assertPdf(print("ar", SECRETARY_A1), "DUPLICATE");
    }

    // AC-52: names of people and fees added later complete the paper, by their id
    @Test
    void print_otherNamesAddedLater() {
        arabicName("ألفا");
        UUID family = school.family();
        UUID child = school.child(
                family, ESTABLISHMENT_A1, "00700", new com.myschool.student.PersonNames("Ben Ali", "Nour", null, null));
        school.enroll(child, school.year, school.level);
        payment = school.paid(family, List.of(cash("430.000")));
        assertPdf(print("ar", SECRETARY_A1), "ORIGINAL");

        school.update("UPDATE student SET last_name_ar = 'بن علي', first_name_ar = 'نور' WHERE id = ?", child);
        school.update(
                "UPDATE guardian SET last_name_ar = 'بن علي', first_name_ar = 'سامي' WHERE family_id = ?", family);
        school.update("UPDATE fee SET name_ar = 'معلوم خاص' WHERE name_ar IS NULL");
        assertPdf(print("ar", SECRETARY_A1), "DUPLICATE");

        assertThat(addedNames()).contains("student:" + child + ":ar", "نور بن علي", "payer:ar", "سامي بن علي");
    }

    // AC-50: a cancelled payment and a rejected cheque can still be printed
    @Test
    void print_cancelledAndRejected() {
        ok(school.status(payment, 1, "reject", PaymentSchool.DAY, OWNER_A));
        assertPdf(print("fr", SECRETARY_A1), "ORIGINAL");
        ok(school.cancel(payment, OWNER_A));
        assertPdf(print("fr", SECRETARY_A1), "DUPLICATE");
    }

    // "If the PDF fails, nothing is written": the next one is still the original
    @Test
    void print_failure_writesNothing(CapturedOutput output) {
        arabicName("ألفا");
        String frozen = content();
        // a letter without a drawing stops the engine in the tests
        school.update("UPDATE receipt SET content = replace(content::text, 'Meriem', 'Mer漢iem')::jsonb");

        assertProblem(print("fr", SECRETARY_A1), HttpStatus.INTERNAL_SERVER_ERROR, "server.error");

        assertThat(school.payment(payment).get("receipt").get("opened").asBoolean())
                .isFalse();
        assertThat(addedNames()).isNull();
        assertThat(fixture.auditRows("receipt.opened"))
                .singleElement()
                .satisfies(row -> assertThat(row).containsEntry("outcome", "error"));
        assertThat(output.getAll()).doesNotContain("漢", "iem");
        school.update("UPDATE receipt SET content = ?::jsonb", frozen);
        assertPdf(print("fr", SECRETARY_A1), "ORIGINAL");
    }

    // AC-57, AC-58, AC-2
    @Test
    void print_rolesAndScope() {
        assertProblem(print("fr", TEACHER_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(print(ESTABLISHMENT_A2, "fr", OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "payment.notFound");
        assertProblem(print(ESTABLISHMENT_A2, "fr", SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(print(ESTABLISHMENT_B1, "fr", OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "payment.notFound");
        assertProblem(print(ESTABLISHMENT_A1, "fr", OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(print("de", OWNER_A), HttpStatus.BAD_REQUEST, "request.malformed");
        assertThat(school.payment(payment).get("receipt").get("opened").asBoolean())
                .isFalse();

        // a former school prints the receipt of the money it received
        school.update(
                "UPDATE student SET establishment_id = ? WHERE id IN (?, ?)",
                ESTABLISHMENT_A2,
                school.child1,
                school.child2);
        assertPdf(print("fr", SECRETARY_A1), "ORIGINAL");
    }

    // AC-59, and no name in the properties of the file
    @Test
    void print_noPersonalData(CapturedOutput output) {
        arabicName("ألفا");
        byte[] file = print("ar", SECRETARY_A1).getResponse().getContentAsByteArray();

        String raw = new String(file, java.nio.charset.StandardCharsets.ISO_8859_1);
        String rows = fixture.auditRows("receipt.opened").toString();
        for (String value : List.of("Meriem", "مريم", "Ben Salah", "Testeur", "1204581", "2222.000", "2 222,000")) {
            assertThat(raw).doesNotContain(value);
            assertThat(rows).doesNotContain(value);
            assertThat(output.getAll()).doesNotContain(value);
        }
    }

    // AC-61: 20 means and 120 installments: the PDF opens in less than 3 seconds, warm
    @Test
    void print_large_fast() {
        UUID family = school.family();
        for (int i = 0; i < 6; i++) {
            UUID child = school.child(family, "006%02d".formatted(i), "Enfant", "طفل");
            school.enroll(child, school.year, school.level);
            school.subscribe(YearMonth.of(2026, 9), child);
        }
        List<Map<String, Object>> means = new ArrayList<>(List.of(cash("1500.000")));
        for (int i = 1; i < 20; i++) {
            means.add(cheque(
                    "1100.000",
                    "C" + i,
                    LocalDate.of(2026, 9, 5).plusMonths(i % 9).toString()));
        }
        print("fr", OWNER_A); // warm
        payment = school.paid(family, means);

        Instant start = Instant.now();
        MvcTestResult result = print("fr", OWNER_A);
        Duration taken = Duration.between(start, Instant.now());

        assertPdf(result, "ORIGINAL");
        assertThat(PdfLayout.pages(result.getResponse().getContentAsByteArray()))
                .isGreaterThanOrEqualTo(2);
        assertThat(taken).isLessThan(Duration.ofSeconds(3));
    }

    // ---------------------------------------------------------------------------------- helpers

    private MvcTestResult print(String language, TestUser user) {
        return print(ESTABLISHMENT_A1, language, user, ORG_A);
    }

    private MvcTestResult print(UUID establishment, String language, TestUser user, UUID tenant) {
        return school.api.post(
                payments(establishment) + "/" + payment.get("id").asString() + "/receipt-prints",
                Map.of("language", language),
                user,
                tenant);
    }

    private static void assertPdf(MvcTestResult result, String copy) {
        assertThat(result).hasStatus(HttpStatus.OK).hasContentTypeCompatibleWith(MediaType.APPLICATION_PDF);
        assertThat(result.getResponse().getHeader("X-Receipt-Copy")).isEqualTo(copy);
        assertThat(result.getResponse().getContentAsByteArray()).startsWith('%', 'P', 'D', 'F');
    }

    private void arabicName(@Nullable String name) {
        school.update("UPDATE establishment SET name_ar = ? WHERE id = ?", name, ESTABLISHMENT_A1);
    }

    private @Nullable String addedNames() {
        return text("added_names");
    }

    private String content() {
        return text("content");
    }

    private @Nullable String text(String column) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT " + column + "::text AS value FROM receipt WHERE payment_id = ?::uuid")
                .param(payment.get("id").asString())
                .query((rs, n) -> java.util.Optional.ofNullable(rs.getString("value")))
                .single()
                .orElse(null));
    }
}
