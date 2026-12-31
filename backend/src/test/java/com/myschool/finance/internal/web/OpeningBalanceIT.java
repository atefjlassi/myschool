package com.myschool.finance.internal.web;

import static com.myschool.testsupport.OpeningSchool.CHANGES;
import static com.myschool.testsupport.OpeningSchool.EFFECTS;
import static com.myschool.testsupport.OpeningSchool.URI;
import static com.myschool.testsupport.OpeningSchool.ahead;
import static com.myschool.testsupport.OpeningSchool.months;
import static com.myschool.testsupport.OpeningSchool.owed;
import static com.myschool.testsupport.OpeningSchool.row;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.OpeningSchool;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-110 AC-1 to AC-22: opening balances typed by hand, and what the pages of F-104 to F-106 say of them. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class OpeningBalanceIT {

    private static final String BASE = ApiCalls.establishment(ESTABLISHMENT_A1);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private OpeningSchool opening;
    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        opening = new OpeningSchool(fixture, mvc, clock).open();
        school = opening.school;
    }

    // ------------------------------------------------------------------------------------- the example of the spec

    // AC-6, AC-8, AC-9, AC-10, AC-11: to the millime
    @Test
    void example_ofTheSpec_everyPageSaysTheSame() {
        JsonNode saved = ok(opening.save(OWNER_A, owed(opening.child1, "560.000"), ahead(opening.child3, "840.000")));
        assertThat(saved.get("owed").asInt()).isEqualTo(1);
        assertThat(saved.get("paidAhead").asInt()).isEqualTo(1);
        assertThat(saved.get("unchanged").asInt()).isZero();

        JsonNode late = school.get(BASE + "/late-families", OWNER_A);
        assertThat(elements(late.get("content"))).singleElement().satisfies(family -> {
            assertThat(family.get("family").get("id").asString()).isEqualTo(opening.familyX.toString());
            assertThat(family.get("late").asString()).isEqualTo("560.000");
            assertThat(family.get("lateOfEarlierYears").asString()).isEqualTo("560.000");
            assertThat(family.get("lateSince").asString()).isEqualTo("2026-12-31");
        });

        JsonNode totals = school.get(BASE + "/money-totals", OWNER_A);
        assertThat(totals.get("late").asString()).isEqualTo("560.000");
        assertThat(totals.get("lateOfEarlierYears").asString()).isEqualTo("560.000");
        JsonNode year = totals.get("year");
        assertThat(year.get("charged").asString()).isEqualTo("5040.000");
        assertThat(year.get("paid").asString()).isEqualTo("840.000");
        assertThat(year.get("late").asString()).isEqualTo("0.000");
        assertThat(year.get("toCome").asString()).isEqualTo("4200.000");

        // the student page
        JsonNode debt = fees(opening.child1).get("openingBalance");
        assertThat(debt.get("kind").asString()).isEqualTo("OWED");
        assertThat(debt.get("left").asString()).isEqualTo("560.000");
        assertThat(debt.get("dueDate").asString()).isEqualTo("2026-12-31");
        assertThat(debt.get("label").asString()).isEqualTo("LATE");
        assertThat(debt.get("recordedBy").get("displayName").asString()).isEqualTo("Owner A");
        assertThat(fees(opening.child1).get("total").asString()).isEqualTo("1680.000");
        assertThat(fees(opening.child2).get("openingBalance").isNull()).isTrue();
        JsonNode ahead = fees(opening.child3);
        assertThat(ahead.get("openingBalance").get("kind").asString()).isEqualTo("PAID_AHEAD");
        assertThat(ahead.get("openingBalance").get("amount").asString()).isEqualTo("840.000");
        assertThat(ahead.get("paid").asString()).isEqualTo("840.000");
        assertThat(ahead.get("left").asString()).isEqualTo("840.000");
        assertThat(elements(ahead.get("installments")).stream()
                        .map(item -> item.get("label").asString()))
                .containsExactly("PAID", "PAID", "PAID", "UPCOMING", "UPCOMING", "UPCOMING");

        // the family page
        JsonNode family = school.get("/api/v1/families/" + opening.familyX + "/fees", OWNER_A);
        assertThat(elements(family.get("children")).stream()
                        .map(child -> child.get("openingBalance").isNull()
                                ? "none"
                                : child.get("openingBalance").get("amount").asString()))
                .containsExactlyInAnyOrder("560.000", "none");
        assertThat(family.get("balances").get(0).get("left").asString()).isEqualTo("3920.000");

        // the payment table
        assertThat(cells(opening.child1).getFirst()).isEqualTo("before LATE 560.000");
        assertThat(cells(opening.child3).getFirst()).isEqualTo("2027-01 PAID 280.000");
        JsonNode box = school.get(gridUri() + "/students/" + opening.child3 + "/months/2027-02", OWNER_A);
        assertThat(elements(box.get("payments"))).isEmpty();
        assertThat(box.get("openingPayment").get("amountHere").asString()).isEqualTo("280.000");
        assertThat(box.get("openingPayment")
                        .get("recordedBy")
                        .get("displayName")
                        .asString())
                .isEqualTo("Owner A");
        JsonNode debtBox = school.get(gridUri() + "/students/" + opening.child1 + "/months/before", OWNER_A);
        assertThat(debtBox.get("installments").get(0).get("kind").asString()).isEqualTo("OPENING_BALANCE");
        assertThat(debtBox.get("openingPayment").isNull()).isTrue();

        // no receipt, nothing in the cash desk, nor in the list of payments
        assertThat(school.count("SELECT count(*) FROM receipt")).isZero();
        assertThat(school.count("SELECT count(*) FROM receipt_counter")).isZero();
        JsonNode desk = school.get(BASE + "/cash-desk", OWNER_A);
        assertThat(desk.get("total").asString()).isEqualTo("0.000");
        assertThat(elements(desk.get("payments"))).isEmpty();
        JsonNode payments = school.get(PaymentSchool.payments(ESTABLISHMENT_A1), OWNER_A);
        assertThat(elements(payments.get("content"))).isEmpty();
        assertThat(elements(payments.get("people"))).isEmpty();

        // the same day, 840.000 in cash: the opening balance first, then January
        JsonNode payment = school.paid(List.of(cash("840.000")));
        assertThat(elements(payment.get("means").get(0).get("lines")).stream()
                        .map(line -> line.get("feeNameFr").asString() + " "
                                + line.get("periodKey").asString() + " "
                                + line.get("amount").asString()))
                .containsExactly("Solde d'ouverture OPENING 560.000", "Scolarité 2027-01 280.000");
        assertThat(payment.get("receipt").get("number").asInt()).isEqualTo(1);
        assertThat(elements(school.get(BASE + "/late-families", OWNER_A).get("content")))
                .isEmpty();
        assertThat(payment.get("balance").get("left").asString()).isEqualTo("3080.000");
        school.update("UPDATE establishment SET name_ar = 'ألفا' WHERE id = ?", ESTABLISHMENT_A1);
        for (String language : List.of("fr", "ar")) {
            MvcTestResult paper = school.api.post(
                    PaymentSchool.payments(ESTABLISHMENT_A1) + "/"
                            + payment.get("id").asString() + "/receipt-prints",
                    Map.of("language", language),
                    OWNER_A,
                    ORG_A);
            assertThat(paper.getResponse().getStatus()).as(language).isEqualTo(200);
        }
    }

    // ------------------------------------------------------------------------------------- the page

    // AC-1: a class, or the students without one
    @Test
    void list_ofAClass_andWithoutClass() {
        UUID alone = school.child(opening.familyY, "004", "Ines", "إيناس");
        school.enroll(alone, school.year, school.level);
        ok(opening.save(DIRECTOR_A1, owed(opening.child1, "10.500"), ahead(alone, "5.000")));

        JsonNode page = school.get(URI + "?schoolClassId=" + opening.schoolClass, DIRECTOR_A1);
        assertThat(page.get("planActive").asBoolean()).isTrue();
        assertThat(page.get("firstMonth").asString()).isEqualTo("2027-01");
        assertThat(page.get("academicYearId").asString()).isEqualTo(school.year.toString());
        assertThat(elements(page.get("students")).stream()
                        .map(row -> row.get("student").get("matricule").asString() + " "
                                + (row.get("balance").isNull()
                                        ? "-"
                                        : row.get("balance").get("kind").asString() + " "
                                                + row.get("balance")
                                                        .get("amount")
                                                        .asString())))
                .containsExactly("001 OWED 10.500", "003 -", "002 -");
        assertThat(elements(page.get("classes")).stream()
                        .map(item -> (item.get("name").isNull()
                                        ? "none"
                                        : item.get("name").asString()) + " "
                                + item.get("students").asInt() + " "
                                + item.get("balances").asInt()))
                .containsExactly("1B1 3 1", "none 1 1");

        JsonNode without = school.get(URI + "?withoutClass=true", DIRECTOR_A1);
        assertThat(elements(without.get("students"))).singleElement().satisfies(row -> {
            assertThat(row.get("effect").get("credit").asString()).isEqualTo("0.000");
            assertThat(months(row.get("effect"))).containsExactly("2027-01 5.000");
        });
        assertThat(elements(school.get(URI, OWNER_A).get("students"))).isEmpty();
        assertProblem(
                school.api.get(URI + "?schoolClassId=" + UUID.randomUUID(), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "class.notFound");
        assertProblem(
                school.api.get(URI + "?withoutClass=true&schoolClassId=" + opening.schoolClass, OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
    }

    // AC-5, AC-14: before the activation
    @Test
    void draftPlan_isClosed_andSaysWhatWouldBeLate() {
        opening = new OpeningSchool(fixture, mvc, clock).draftFromSeptember();
        school = opening.school;

        JsonNode page = school.get(URI, OWNER_A);
        assertThat(page.get("planActive").asBoolean()).isFalse();
        assertThat(elements(page.get("classes"))).isEmpty();
        assertProblem(opening.save(OWNER_A, owed(opening.child1, "10.000")), HttpStatus.CONFLICT, "feePlan.notActive");
        assertProblem(
                school.api.post(EFFECTS, Map.of("rows", List.of(owed(opening.child1, "1.000"))), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "feePlan.notActive");

        String preview = PaymentSchool.planUri(ESTABLISHMENT_A1, school.year) + "/activation-preview";
        // registration and four months, for three children
        assertThat(school.get(preview, OWNER_A).get("alreadyLate").asString()).isEqualTo("3810.000");
        opening.billFrom("2027-01");
        assertThat(school.get(preview, OWNER_A).get("alreadyLate").asString()).isEqualTo("0.000");
    }

    // AC-2, AC-3: all or none
    @ParameterizedTest
    @CsvSource({
        "OWED, 0.000, rows[1].amount, validation.invalid",
        "PAID_AHEAD, -1.000, rows[1].amount, validation.format",
        "OWED, , rows[1].amount, validation.required",
        ", 5.000, rows[1].amount, validation.invalid",
        "OWED, 1000000000.000, rows[1].amount, validation.format",
    })
    void save_oneWrongRow_nothingSaved(String kind, String amount, String field, String code) {
        MvcTestResult result =
                opening.save(OWNER_A, owed(opening.child1, "10.000"), row(opening.child2, null, kind, amount));

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(errors(result)).containsExactly(field + " " + code);
        assertThat(school.count("SELECT count(*) FROM opening_balance")).isZero();
    }

    @Test
    void save_sameStudentTwice_orFourDecimals_refused() {
        MvcTestResult twice = opening.save(OWNER_A, owed(opening.child1, "10.000"), ahead(opening.child1, "20.000"));
        assertThat(errors(twice)).containsExactly("rows[1].studentId validation.invalid");
        assertProblem(
                opening.save(OWNER_A, owed(opening.child1, "10.0001")), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    // AC-19: one foreign student among the rows
    @Test
    void save_unknownStudent_refusesEverything() {
        UUID elsewhere = school.child(opening.familyY, "009", "Sami", "سامي"); // not enrolled
        for (UUID student : List.of(UUID.randomUUID(), elsewhere)) {
            assertProblem(
                    opening.save(OWNER_A, owed(opening.child1, "10.000"), owed(student, "10.000")),
                    HttpStatus.NOT_FOUND,
                    "student.notFound");
        }
        assertThat(school.count("SELECT count(*) FROM installment WHERE origin = 'OPENING'"))
                .isZero();
    }

    // AC-4: the same request twice, also at the same time
    @Test
    void save_twice_savesOnce() {
        Map<String, Object> debt = owed(opening.child1, "560.000");
        Map<String, Object> money = ahead(opening.child3, "300.000");
        List<CompletableFuture<MvcTestResult>> running = Stream.of(1, 2, 3)
                .map(n -> CompletableFuture.supplyAsync(() -> opening.save(OWNER_A, debt, money)))
                .toList();

        assertThat(running.stream().map(CompletableFuture::join))
                .allSatisfy(result -> assertThat(result.getResponse().getStatus())
                        .as(() -> Json.body(result).toString())
                        .isEqualTo(200));
        assertThat(ok(opening.save(OWNER_A, debt, money)).get("unchanged").asInt())
                .isEqualTo(2);
        assertThat(school.count("SELECT count(*) FROM opening_balance_change")).isEqualTo(2);
        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM audit_event WHERE action = 'openingBalance.saved'"
                        + " AND outcome = 'ok'"))
                .isEqualTo(2);
    }

    // AC-4: the second user is told, with the row
    @Test
    void save_changedByAnotherUser_conflict() {
        ok(opening.save(OWNER_A, owed(opening.child1, "560.000")));

        MvcTestResult second =
                opening.save(DIRECTOR_A1, owed(opening.child2, "1.000"), owed(opening.child1, "500.000"));

        assertProblem(second, HttpStatus.CONFLICT, "resource.conflict");
        assertThat(errors(second)).containsExactly("rows[1] resource.conflict");
        assertThat(opening.of(opening.child2).get("balance").isNull()).isTrue();
    }

    // ------------------------------------------------------------------------------------- paid ahead

    // AC-10: what is shown before is what is saved
    @ParameterizedTest
    @CsvSource({
        "100.000, '2027-01 100.000', 0.000",
        "300.000, '2027-01 280.000 settled|2027-02 20.000', 0.000",
        "1700.500, '2027-01 280.000 settled|2027-02 280.000 settled|2027-03 280.000 settled|2027-04 280.000 settled|"
                + "2027-05 280.000 settled|2027-06 280.000 settled', 20.500",
    })
    void effect_ofMoneyPaidAhead_isWhatIsSaved(String amount, String months, String credit) {
        JsonNode preview = opening.effect(ahead(opening.child3, amount));
        assertThat(school.count("SELECT count(*) FROM payment")).isZero();
        ok(opening.save(OWNER_A, ahead(opening.child3, amount)));

        JsonNode saved = opening.of(opening.child3).get("effect");
        assertThat(months(preview)).containsExactly(months.split("\\|"));
        assertThat(preview.get("credit").asString()).isEqualTo(credit);
        assertThat(preview.get("late").asString()).isEqualTo("0.000");
        assertThat(saved).isEqualTo(preview);

        // another amount: the present one does not count twice
        JsonNode again = opening.effect(ahead(opening.child3, "420.000"));
        ok(opening.change(opening.child3, "PAID_AHEAD", "420.000"));
        assertThat(months(again)).containsExactly("2027-01 280.000 settled", "2027-02 140.000");
        assertThat(opening.of(opening.child3).get("effect")).isEqualTo(again);
    }

    // AC-10: a month already covered by a cheque is left alone
    @Test
    void paidAhead_monthCoveredByACheque_paysTheNext() {
        school.paid(opening.familyY, List.of(cheque("280.000", "11", "2027-01-20")));

        ok(opening.save(OWNER_A, ahead(opening.child3, "280.000")));

        assertThat(months(opening.of(opening.child3).get("effect"))).containsExactly("2027-02 280.000 settled");
    }

    // AC-12: credit, refund, and what the balance can become then (gap 2)
    @Test
    void paidAhead_refunded_cannotChangeUntilTheRefundIsCancelled() {
        school.family = opening.familyX;
        ok(opening.save(OWNER_A, ahead(opening.child1, "1700.000")));
        assertThat(school.account(OWNER_A)
                        .get("balance")
                        .get("refundableCredit")
                        .asString())
                .isEqualTo("20.000");
        JsonNode refund = ok(school.refund(school.refundRequest("20.000", "CASH"), OWNER_A));

        MvcTestResult refused = opening.change(opening.child1, "PAID_AHEAD", "1690.000");
        assertProblem(refused, HttpStatus.CONFLICT, "payment.refunded");
        assertThat(errors(refused)).containsExactly("rows[0] payment.refunded");
        assertProblem(opening.change(opening.child1, null, null), HttpStatus.CONFLICT, "payment.refunded");

        // the refund is in the lists, and says that its payment cannot be opened
        JsonNode reversal =
                school.get(BASE + "/payment-reversals", OWNER_A).get("content").get(0);
        assertThat(reversal.get("fromOpeningBalance").asBoolean()).isTrue();
        assertThat(reversal.get("refundVersion").asLong())
                .isEqualTo(refund.get("version").asLong());
        assertProblem(
                school.api.get(
                        PaymentSchool.payments(ESTABLISHMENT_A1) + "/"
                                + reversal.get("paymentId").asString(),
                        OWNER_A,
                        ORG_A),
                HttpStatus.NOT_FOUND,
                "payment.notFound");
        JsonNode movement =
                school.get(BASE + "/cash-desk", OWNER_A).get("movements").get(0);
        assertThat(movement.get("amount").asString()).isEqualTo("-20.000");
        assertThat(movement.get("fromOpeningBalance").asBoolean()).isTrue();

        ok(school.cancelRefund(refund, OWNER_A));
        ok(opening.change(opening.child1, "PAID_AHEAD", "1690.000"));
        assertThat(school.account(OWNER_A).get("balance").get("credit").asString())
                .isEqualTo("10.000");
        // cancelled by the change, but never in the cancellations of the school
        assertThat(elements(school.get(BASE + "/payment-reversals", OWNER_A).get("content")))
                .hasSize(1);
    }

    // AC-11: the operations of F-105 do not know it
    @Test
    void openingPayment_cannotBeOpenedNorCancelled() {
        ok(opening.save(OWNER_A, ahead(opening.child3, "280.000")));
        String id = fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT id FROM payment WHERE origin = 'OPENING'")
                        .query(UUID.class)
                        .single())
                .toString();
        String uri = PaymentSchool.payments(ESTABLISHMENT_A1) + "/" + id;

        assertProblem(school.api.get(uri, OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "payment.notFound");
        assertProblem(
                school.api.post(uri + "/cancel", Map.of("version", 0, "reason", "x"), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "payment.notFound");
        assertProblem(
                school.api.post(uri + "/receipt-prints", Map.of("language", "fr"), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "payment.notFound");
        assertProblem(
                school.effect(Map.of("action", "CANCEL_PAYMENT", "paymentId", id), OWNER_A),
                HttpStatus.NOT_FOUND,
                "payment.notFound");
        // same amount and day: not a duplicate, a payment in cash can follow
        ok(school.record(school.request(ESTABLISHMENT_A1, opening.familyY, List.of(cash("280.000"))), OWNER_A));
    }

    // ------------------------------------------------------------------------------------- correct a mistake

    // AC-13: up, down below what is paid, removed, and entered again; the history keeps everything
    @Test
    void debt_changedAndRemoved_moneyBecomesCredit_historyStays() {
        ok(opening.save(OWNER_A, owed(opening.child1, "560.000")));
        school.paid(List.of(cash("400.000")));
        assertThat(opening.of(opening.child1).get("effect").get("late").asString())
                .isEqualTo("160.000");

        ok(opening.change(opening.child1, "OWED", "600.000"));
        assertThat(opening.of(opening.child1).get("effect").get("late").asString())
                .isEqualTo("200.000");

        JsonNode lower = opening.effect(owed(opening.child1, "300.000"));
        assertThat(lower.get("late").asString()).isEqualTo("0.000");
        assertThat(lower.get("credit").asString()).isEqualTo("100.000");
        ok(opening.change(opening.child1, "OWED", "300.000"));
        assertThat(credit()).isEqualTo("100.000");

        ok(opening.change(opening.child1, null, null));
        assertThat(credit()).isEqualTo("400.000");
        assertThat(opening.of(opening.child1).get("balance").isNull()).isTrue();
        assertThat(fees(opening.child1).get("openingBalance").isNull()).isTrue();

        clock.set(OpeningSchool.DAY.plusDays(3));
        ok(opening.change(opening.child1, "OWED", "50.000"));
        assertThat(school.count("SELECT count(*) FROM installment WHERE origin = 'OPENING'"))
                .isEqualTo(1);

        JsonNode history = school.get(CHANGES + "?schoolClassId=" + opening.schoolClass, DIRECTOR_A1);
        assertThat(elements(history.get("content")).stream()
                        .map(item -> text(item, "kindBefore") + " " + text(item, "amountBefore") + " > "
                                + text(item, "kindAfter") + " " + text(item, "amountAfter")))
                .containsExactly(
                        "null null > OWED 50.000",
                        "OWED 300.000 > null null",
                        "OWED 600.000 > OWED 300.000",
                        "OWED 560.000 > OWED 600.000",
                        "null null > OWED 560.000");
        JsonNode first = history.get("content").get(0);
        assertThat(first.get("by").get("displayName").asString()).isEqualTo("Owner A");
        assertThat(first.get("source").asString()).isEqualTo("MANUAL");
        assertThat(first.get("student").get("className").asString()).isEqualTo("1B1");
        assertThat(elements(school.get(CHANGES + "?withoutClass=true", OWNER_A).get("content")))
                .isEmpty();
    }

    // AC-13: from one kind to the other, and back
    @Test
    void debt_toPaidAhead_andBack() {
        ok(opening.save(OWNER_A, owed(opening.child1, "560.000")));

        ok(opening.change(opening.child1, "PAID_AHEAD", "280.000"));
        assertThat(cells(opening.child1).getFirst()).isEqualTo("2027-01 PAID 280.000");
        assertThat(school.count("SELECT count(*) FROM installment WHERE origin = 'OPENING' AND status = 'ACTIVE'"))
                .isZero();

        ok(opening.change(opening.child1, "OWED", "100.000"));
        assertThat(cells(opening.child1)).startsWith("before LATE 100.000", "2027-01 UPCOMING 280.000");
        assertThat(credit()).isEqualTo("0.000");
    }

    // AC-8: a cheque that comes back
    @Test
    void debt_paidByChequeThenRejected_isLateAgain() {
        ok(opening.save(OWNER_A, owed(opening.child1, "560.000")));
        JsonNode payment = school.paid(List.of(cheque("560.000", "77", "2027-01-20")));
        assertThat(elements(school.get(BASE + "/late-families", OWNER_A).get("content")))
                .isEmpty();
        assertThat(fees(opening.child1).get("openingBalance").get("label").asString())
                .isEqualTo("COVERED_BY_CHEQUE");

        clock.set(LocalDate.of(2027, 1, 22));
        ok(school.status(payment, 0, "reject", LocalDate.of(2027, 1, 22), OWNER_A));

        JsonNode late =
                school.get(BASE + "/late-families?rejectedCheque=true", OWNER_A).get("content");
        assertThat(elements(late)).hasSize(1);
        assertThat(late.get(0).get("lateOfEarlierYears").asString()).isEqualTo("560.000");
    }

    // ------------------------------------------------------------------------------------- the student changes

    // AC-15: prices, level, departure
    @Test
    void debt_neverChangedByThePlan() {
        ok(opening.save(OWNER_A, owed(opening.child1, "560.000")));

        ok(school.changePrice("TUITION", "300.000", java.time.YearMonth.of(2027, 2)));
        ok(school.api.post(
                "/api/v1/students/" + opening.child1 + "/archive",
                Map.of(
                        "version",
                        school.get("/api/v1/students/" + opening.child1, OWNER_A)
                                .get("version")
                                .asLong(),
                        "archivedOn",
                        OpeningSchool.DAY,
                        "reason",
                        "TRANSFERRED"),
                OWNER_A,
                ORG_A));

        JsonNode late = school.get(BASE + "/late-families?former=true", OWNER_A).get("content");
        assertThat(elements(late)).hasSize(1);
        assertThat(late.get(0).get("lateOfEarlierYears").asString()).isEqualTo("560.000");
        // the balance of a student who left can still be corrected
        ok(opening.change(opening.child1, "OWED", "500.000"));
        assertThat(opening.of(opening.child1).get("balance").get("amount").asString())
                .isEqualTo("500.000");
    }

    // AC-16: the money stays with the family that paid
    @Test
    void familyChanged_moneyPaidAheadStaysWithTheFamilyThatPaid() {
        ok(opening.save(OWNER_A, ahead(opening.child1, "1700.000")));
        school.update("UPDATE student SET family_id = ? WHERE id = ?", opening.familyY, opening.child1);

        ok(opening.change(opening.child1, "PAID_AHEAD", "1710.000"));

        assertThat(school.count(
                        "SELECT count(*) FROM payment WHERE origin = 'OPENING' AND cancelled_at IS NULL"
                                + " AND family_id = ? AND total = 1710",
                        opening.familyX))
                .isEqualTo(1);
        assertThat(credit()).isEqualTo("30.000");
    }

    // AC-17
    @Test
    void enrollment_cannotBeCancelledWithABalance() {
        UUID child = school.child(opening.familyY, "010", "Lina", "لينا");
        school.enroll(child, school.year, school.level);
        ok(opening.save(OWNER_A, ahead(child, "1.000")));

        assertProblem(cancelEnrollment(child), HttpStatus.CONFLICT, "enrollment.inUse");
        ok(opening.change(child, "OWED", "10.000"));
        assertProblem(cancelEnrollment(child), HttpStatus.CONFLICT, "enrollment.inUse");
        ok(opening.change(child, null, null));

        assertThat(cancelEnrollment(child).getResponse().getStatus()).isEqualTo(204);
        assertThat(school.count("SELECT count(*) FROM opening_balance WHERE student_id = ?", child))
                .isZero();
        assertThat(school.count("SELECT count(*) FROM installment WHERE student_id = ?", child))
                .isZero();
    }

    // AC-17: an import made by mistake
    @Test
    void importedStudent_undoRefusedUntilTheBalanceIsRemoved() {
        JsonNode item = ok(school.api.post(
                BASE + "/student-imports",
                Map.of(
                        "fileName",
                        "x.xlsx",
                        "placement",
                        Map.of("offeredLevelId", school.level),
                        "families",
                        List.of(Map.of(
                                "guardian",
                                Map.of("firstNameAr", "سامي", "lastNameAr", "الزواري"),
                                "students",
                                List.of(Map.of("firstNameAr", "لينا", "lastNameAr", "الزواري"))))),
                OWNER_A,
                ORG_A));
        UUID child = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id FROM student WHERE import_id IS NOT NULL")
                .query(UUID.class)
                .single());
        String undo = BASE + "/student-imports/" + item.get("id").asString() + "/undo";
        // all of it is credit: nothing is on the months of the plan
        ok(opening.save(OWNER_A, ahead(child, "5000.000")));
        assertThat(school.api.post(undo, null, OWNER_A, ORG_A).getResponse().getStatus())
                .isEqualTo(409);
        ok(opening.change(child, null, null));

        ok(school.api.post(undo, null, OWNER_A, ORG_A));
        assertThat(school.count("SELECT count(*) FROM student WHERE id = ?", child))
                .isZero();
    }

    // AC-12: money paid ahead follows the rules of any money when the student leaves
    @ParameterizedTest
    @CsvSource({"KEEP, 0.000, 840.000", "RELEASE, 560.000, 280.000"})
    void paidAhead_studentLeaves_keptOrReleased(String choice, String credit, String paid) {
        ok(opening.save(OWNER_A, ahead(opening.child1, "840.000")));
        ok(school.api.post(
                "/api/v1/students/" + opening.child1 + "/archive",
                Map.of(
                        "version",
                        school.get("/api/v1/students/" + opening.child1, OWNER_A)
                                .get("version")
                                .asLong(),
                        "archivedOn",
                        OpeningSchool.DAY,
                        "reason",
                        "TRANSFERRED",
                        "paidInstallmentsChoice",
                        choice),
                OWNER_A,
                ORG_A));

        assertThat(credit()).isEqualTo(credit);
        assertThat(fees(opening.child1).get("paid").asString()).isEqualTo(paid);
        if (choice.equals("RELEASE")) {
            ok(school.refund(school.refundRequest("560.000", "CASH"), OWNER_A));
        }
    }

    // ------------------------------------------------------------------------------------- access and audit

    // AC-21: a suspended organization changes nothing
    @Test
    void suspendedOrganization_changesNothing() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertThat(opening.save(OWNER_A, owed(opening.child1, "1.000"))
                        .getResponse()
                        .getStatus())
                .isEqualTo(403);
        assertThat(school.count("SELECT count(*) FROM opening_balance")).isZero();
    }

    // AC-18: those who receive money see the result, and cannot write it
    @Test
    void otherRoles_seeTheAmounts_cannotOpenThePage() {
        ok(opening.save(OWNER_A, owed(opening.child1, "560.000")));
        for (TestUser user : List.of(SECRETARY_A1, ACCOUNTANT_A1)) {
            assertProblem(school.api.get(URI, user, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertProblem(opening.save(user, owed(opening.child2, "1.000")), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertProblem(school.api.get(CHANGES, user, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertThat(ok(school.api.get(feesUri(opening.child1), user, ORG_A))
                            .get("openingBalance")
                            .get("amount")
                            .asString())
                    .isEqualTo("560.000");
        }
    }

    // AC-19: another organization
    @Test
    void otherOrganization_readsAndWritesNothing() {
        ok(opening.save(OWNER_A, owed(opening.child1, "560.000"), ahead(opening.child3, "280.000")));

        for (String uri : List.of(URI, CHANGES)) {
            assertProblem(school.api.get(uri, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        }
        Map<String, Object> body = Map.of("source", "MANUAL", "rows", List.of(owed(opening.child1, "1.000")));
        assertProblem(school.api.put(URI, body, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(
                school.api.post(EFFECTS, Map.of("rows", List.of(owed(opening.child1, "1.000"))), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertThat(opening.of(opening.child1).get("balance").get("amount").asString())
                .isEqualTo("560.000");
    }

    // AC-20: ids and codes only
    @Test
    void auditAndLogs_holdNoNameNorAmount(CapturedOutput output) {
        ok(opening.save(OWNER_A, owed(opening.child1, "561.234")));
        ok(opening.change(opening.child1, null, null));

        List<String> events = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT action || ' ' || target_type || ' ' || target_id || ' ' || context_type || ' '"
                        + " || context_id || ' ' || COALESCE(reason, '-') FROM audit_event"
                        + " WHERE action LIKE 'openingBalance.%' ORDER BY occurred_at")
                .query(String.class)
                .list());
        String who = " STUDENT " + opening.child1 + " FAMILY " + opening.familyX + " -";
        assertThat(events).containsExactly("openingBalance.saved" + who, "openingBalance.removed" + who);
        assertThat(output.getAll()).doesNotContain("561.234", "Meriem", "مريم");
    }

    // ---------------------------------------------------------------------------------- helpers

    private JsonNode fees(UUID student) {
        return school.get(feesUri(student), OWNER_A);
    }

    private String feesUri(UUID student) {
        return ApiCalls.year(ESTABLISHMENT_A1, school.year) + "/student-fees/" + student;
    }

    private String gridUri() {
        return ApiCalls.year(ESTABLISHMENT_A1, school.year) + "/payment-grid";
    }

    /** {@code before LATE 560.000}. */
    private List<String> cells(UUID student) {
        return elements(school.get(gridUri() + "?offeredLevelId=" + school.level, OWNER_A)
                        .get("students"))
                .stream()
                .filter(row -> row.get("student").get("id").asString().equals(student.toString()))
                .flatMap(row -> elements(row.get("cells")).stream())
                .map(cell -> cell.get("month").asString() + " "
                        + cell.get("label").asString() + " " + cell.get("total").asString())
                .toList();
    }

    /** Of family X. */
    private String credit() {
        return school.account(OWNER_A).get("balance").get("credit").asString();
    }

    private MvcTestResult cancelEnrollment(UUID student) {
        JsonNode enrollment = school.get("/api/v1/students/" + student + "/enrollments", OWNER_A)
                .get("content")
                .get(0);
        return school.api.delete(
                "/api/v1/students/" + student + "/enrollments/"
                        + enrollment.get("id").asString() + "?version="
                        + enrollment.get("version").asLong(),
                OWNER_A,
                ORG_A);
    }

    private static String text(JsonNode node, String field) {
        return node.get(field).isNull() ? "null" : node.get(field).asString();
    }

    private static List<String> errors(MvcTestResult result) {
        List<String> errors = new ArrayList<>();
        Json.body(result)
                .get("errors")
                .forEach(error -> errors.add(
                        error.get("field").asString() + " " + error.get("code").asString()));
        return errors;
    }
}
