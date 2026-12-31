package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.excel.SheetReader;
import com.myschool.shared.excel.SheetRow;
import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.OpeningSchool;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.Workbooks;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-110 AC-32: 1,500 students calculated in less than 10 seconds and saved in less than 30. */
@Slf4j
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class OpeningBalanceLoadIT {

    private static final int STUDENTS = 1_500;

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    @Test
    void wholeSchool_calculatedUnderTen_andSavedUnderThirtySeconds() {
        OpeningSchool opening = new OpeningSchool(fixture, mvc, clock).open();
        PaymentSchool school = opening.school;
        copy(opening);
        String base = ApiCalls.establishment(ESTABLISHMENT_A1);

        byte[] file = timed(
                "file",
                Duration.ofSeconds(10),
                () -> school.api
                        .post(base + "/opening-balance-files", Map.of("language", "FR"), OWNER_A, ORG_A)
                        .getResponse()
                        .getContentAsByteArray());
        byte[] filled = fill(file);
        JsonNode preview = timed(
                "calculation",
                Duration.ofSeconds(10),
                () -> ok(mvc.post()
                        .uri(base + "/opening-balance-file-previews")
                        .multipart()
                        .file(new MockMultipartFile("file", "x.xlsx", "application/octet-stream", filled))
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A))
                        .exchange()));
        List<Map<String, Object>> rows = elements(preview.get("rows")).stream()
                .map(row -> OpeningSchool.row(
                        UUID.fromString(row.get("student").get("id").asString()),
                        null,
                        row.get("kind").asString(),
                        row.get("amount").asString()))
                .toList();
        assertThat(rows).hasSize(STUDENTS + 3);

        JsonNode saved = timed(
                "save",
                Duration.ofSeconds(30),
                () -> ok(school.api.put(
                        base + "/opening-balances", Map.of("source", "EXCEL", "rows", rows), OWNER_A, ORG_A)));

        assertThat(saved.get("owed").asInt() + saved.get("paidAhead").asInt()).isEqualTo(STUDENTS + 3);
        assertThat(saved.get("paidAhead").asInt()).isGreaterThan(STUDENTS / 3);
        timed(
                "page of a class",
                Duration.ofSeconds(5),
                () -> school.get(base + "/opening-balances?schoolClassId=" + opening.schoolClass, OWNER_A));
    }

    /** One in two paid 840.000 ahead; the others owe two months. */
    private static byte[] fill(byte[] file) {
        List<SheetRow> rows = SheetReader.read(file, 5_000);
        List<List<Object>> filled = new ArrayList<>();
        filled.add(new ArrayList<>(rows.get(1).cells().values()));
        for (int i = 2; i < rows.size(); i++) {
            SheetRow row = rows.get(i);
            boolean ahead = i % 2 == 0;
            List<Object> line = new ArrayList<>(List.of(row.cell(0), row.cell(1), row.cell(2), 280, 280, 280));
            line.add(ahead ? 280 : null);
            line.add(ahead ? 280 : null);
            line.add(null);
            line.add(ahead ? 840 : null);
            filled.add(line);
        }
        return Workbooks.of(filled);
    }

    private static <T> T timed(String name, Duration limit, Supplier<T> work) {
        long start = System.nanoTime();
        T result = work.get();
        Duration duration = Duration.ofNanos(System.nanoTime() - start);
        log.info("{}: {} ms", name, duration.toMillis());
        assertThat(duration).as(name).isLessThan(limit);
        return result;
    }

    /** Copies child 3, with its family, enrollment and installments. */
    private static void copy(OpeningSchool opening) {
        PaymentSchool school = opening.school;
        String student = "'" + opening.child3 + "'";
        String family = "'" + opening.familyY + "'";
        // one statement: a family needs its primary guardian at the commit
        school.update("WITH families AS (" + insert("family", "'id', md5('f' || n)::uuid", "t.id = " + family) + ") "
                + insert(
                        "guardian",
                        "'id', md5('g' || n)::uuid, 'family_id', md5('f' || n)::uuid, 'phone', '+2165' || lpad(n::text, 7, '0')",
                        "t.family_id = " + family + " AND t.is_primary"));
        school.update(insert(
                "student",
                "'id', md5('s' || n)::uuid, 'family_id', md5('f' || n)::uuid, 'matricule', 'L' || n",
                "t.id = " + student));
        school.update(insert(
                "enrollment",
                "'id', md5('e' || n)::uuid, 'student_id', md5('s' || n)::uuid",
                "t.student_id = " + student));
        school.update(insert(
                "enrollment_placement",
                "'id', md5('p' || n)::uuid, 'enrollment_id', md5('e' || n)::uuid",
                "t.enrollment_id = (SELECT id FROM enrollment WHERE student_id = " + student + ")"));
        school.update(insert(
                "installment",
                "'id', md5('i' || n || t.id)::uuid, 'student_id', md5('s' || n)::uuid",
                "t.student_id = " + student));
        for (String table : List.of("installment", "student", "family", "guardian", "enrollment")) {
            school.update("ANALYZE " + table);
        }
    }

    private static String insert(String table, String changes, String which) {
        return "INSERT INTO " + table + " SELECT (jsonb_populate_record(t, jsonb_build_object(" + changes
                + "))).* FROM " + table + " t, generate_series(1, " + STUDENTS + ") n WHERE " + which;
    }
}
