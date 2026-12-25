package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.DAY;
import static com.myschool.testsupport.PaymentSchool.account;
import static com.myschool.testsupport.PaymentSchool.bill;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.exampleMeans;
import static com.myschool.testsupport.PaymentSchool.line;
import static com.myschool.testsupport.PaymentSchool.means;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.PaymentSchool.payments;
import static com.myschool.testsupport.PaymentSchool.sharing;
import static com.myschool.testsupport.PaymentSchool.transfer;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-105 part A: what a family owes, the payment, its receipt, credit, and what F-104 does with paid installments. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class PaymentIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    // ------------------------------------------------------------------------------------- the example

    // The example of the spec on 20 September, to the millime (AC-7, AC-9, AC-16, AC-17, AC-41, AC-42)
    @Test
    void record_exampleOfTheSpec() {
        JsonNode before = school.account(SECRETARY_A1);
        assertBalance(before.get("balance"), "0.000", "0.000", "6430.000", "0.000");
        assertThat(before.get("dueToday").asString()).isEqualTo("832.000");

        JsonNode proposal = ok(school.propose(ESTABLISHMENT_A1, school.family, exampleMeans(), SECRETARY_A1));
        assertThat(proposal.get("total").asString()).isEqualTo("2222.000");
        assertThat(proposal.get("shared").asString()).isEqualTo("2222.000");
        assertThat(proposal.get("credit").asString()).isEqualTo("0.000");
        assertThat(elements(proposal.get("means")).stream()
                        .map(item -> item.get("lines").size()))
                .containsExactly(5, 4, 4);
        assertBalance(proposal.get("balanceAfter"), "900.000", "1322.000", "4208.000", "0.000");

        JsonNode payment =
                ok(school.record(school.request(school.family, exampleMeans(), sharing(proposal)), SECRETARY_A1));

        assertThat(payment.get("total").asString()).isEqualTo("2222.000");
        assertThat(payment.get("status").asString()).isEqualTo("TO_CASH");
        assertThat(payment.get("receipt").get("academicYearLabel").asString()).isEqualTo("2026-2027");
        assertThat(payment.get("receipt").get("number").asInt()).isEqualTo(1);
        assertThat(payment.get("receipt").get("opened").asBoolean()).isFalse();
        assertThat(payment.get("recordedBy").get("displayName").asString()).isEqualTo("Secretary A1");
        assertBalance(payment.get("balance"), "900.000", "1322.000", "4208.000", "0.000");
        // by due date and means: the table of the spec
        assertThat(byDueDate(payment, 0))
                .containsExactly("2026-09-15 131 430.000", "2026-09-15 132 402.000", "2026-10-05 131 68.000");
        assertThat(byDueDate(payment, 1))
                .containsExactly("2026-10-05 131 212.000", "2026-10-05 132 342.000", "2026-11-05 131 68.000");
        assertThat(byDueDate(payment, 2))
                .containsExactly("2026-11-05 131 212.000", "2026-11-05 132 342.000", "2026-12-05 131 146.000");

        JsonNode after = school.account(SECRETARY_A1);
        assertThat(after.get("balance")).isEqualTo(payment.get("balance"));
        assertThat(after.get("dueToday").asString()).isEqualTo("0.000");
        JsonNode december = after.get("installments").get(0);
        assertThat(december.get("dueDate").asString()).isEqualTo("2026-12-05");
        assertThat(december.get("covered").asString()).isEqualTo("146.000");
        assertThat(december.get("left").asString()).isEqualTo("134.000");
        assertThat(december.get("label").asString()).isEqualTo("PARTIAL");
        clock.set(LocalDate.of(2026, 12, 6));
        assertThat(school.account(SECRETARY_A1)
                        .get("installments")
                        .get(0)
                        .get("label")
                        .asString())
                .isEqualTo("LATE");
        assertThat(ok(school.api.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), SECRETARY_A1, ORG_A))
                        .get("means"))
                .isEqualTo(payment.get("means"));
    }

    // AC-44, AC-46, AC-48: frozen, both languages, months on one line; later changes do not touch it
    @Test
    void receipt_contentIsFrozen() {
        school.update("UPDATE organization SET tax_id = '1234567/A/M/000' WHERE id = ?", ORG_A);
        school.update(
                "UPDATE establishment SET name_ar = 'ألفا', address_fr = '1 rue X', phone = '+21671000001' WHERE id = ?",
                ESTABLISHMENT_A1);
        JsonNode payment = ok(school.record(
                school.request(List.of(cash("2800.000"), transfer("500.000", "VIR-1", "2026-09-19"))), SECRETARY_A1));
        assertThat(payment.get("receiptWarnings")).isEmpty();
        String frozen = content(id(payment));
        JsonNode content = Json.MAPPER.readTree(frozen);

        assertThat(content.get("establishment").get("nameFr").asString()).isEqualTo("Alpha Primaire");
        assertThat(content.get("establishment").get("nameAr").asString()).isEqualTo("ألفا");
        assertThat(content.get("organization").get("taxId").asString()).isEqualTo("1234567/A/M/000");
        assertThat(content.get("payer").get("lastNameFr").asString()).isEqualTo("Testeur");
        assertThat(content.get("receivedBy").get("displayName").asString()).isEqualTo("Secretary A1");
        assertThat(content.get("total").asString()).isEqualTo("3300.000");
        assertThat(content.get("means").get(1).get("number").asString()).isEqualTo("VIR-1");
        JsonNode meriem = content.get("children").get(0);
        assertThat(meriem.get("firstNameAr").asString()).isEqualTo("مريم");
        JsonNode tuition = elements(meriem.get("lines")).stream()
                .filter(item -> item.get("kind").asString().equals("TUITION"))
                .findFirst()
                .orElseThrow();
        assertThat(tuition.get("firstPeriod").asString()).isEqualTo("2026-09");
        assertThat(tuition.get("lastPeriod").asString()).isEqualTo("2027-01");
        assertThat(tuition.get("total").asString()).isEqualTo("1400.000");
        BigDecimal lines = elements(content.get("children")).stream()
                .flatMap(child -> elements(child.get("lines")).stream())
                .map(item -> new BigDecimal(item.get("total").asString()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(lines.add(new BigDecimal(content.get("credit").asString()))).isEqualByComparingTo("3300.000");

        school.update("UPDATE establishment SET name_fr = 'Autre' WHERE id = ?", ESTABLISHMENT_A1);
        school.update("UPDATE student SET first_name_fr = 'Autre' WHERE id = ?", school.child1);
        school.update("UPDATE fee SET name_fr = 'Autre'");
        assertThat(content(id(payment))).isEqualTo(frozen);
        // the detail keeps the name of the fee of that day too
        assertThat(ok(school.api.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), OWNER_A, ORG_A))
                        .toString())
                .doesNotContain("\"feeNameFr\":\"Autre\"");
    }

    // AC-6: a guardian of the family; removed later, the name stays
    @Test
    void payer_guardianOfTheFamily_nameCopied() {
        Map<String, Object> request = school.request(List.of(cash("10.000")));
        request.put("payerGuardianId", school.primaryGuardian(school.family()));
        MvcTestResult refused = school.record(request, SECRETARY_A1);
        assertThat(StudentCalls.errors(refused)).containsExactly("payerGuardianId:validation.invalid");

        UUID aunt = UUID.randomUUID();
        school.update(
                "INSERT INTO guardian (id, tenant_id, family_id, last_name_fr, first_name_fr, relationship, search_text,"
                        + " name_norm_version) VALUES (?, ?, ?, 'Testeur', 'Tante', 'OTHER', ' testeur tante ', 1)",
                aunt,
                ORG_A,
                school.family);
        request.put("payerGuardianId", aunt);
        JsonNode payment = ok(school.record(request, SECRETARY_A1));
        school.update("DELETE FROM guardian WHERE id = ?", aunt);

        assertThat(ok(school.api.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), OWNER_A, ORG_A))
                        .get("payer")
                        .get("firstNameFr")
                        .asString())
                .isEqualTo("Tante");
        assertThat(school.count("SELECT count(*) FROM payment WHERE payer_guardian_id IS NULL"))
                .isEqualTo(1);
    }

    // ------------------------------------------------------------------------------------- refusals

    // AC-3, AC-4, AC-5, AC-8: nothing is saved
    @Test
    void record_invalid_400() {
        String tuition = school.installment(school.child1, "TUITION", "2026-09").toString();
        Map<String, Object> request = school.request(
                school.family,
                List.of(cash("10.000"), means("CHEQUE", "5.000", null, "1", null)),
                List.of(line(tuition, "15.000", "280.000")));
        assertThat(StudentCalls.errors(school.record(request, SECRETARY_A1)))
                .containsExactly("means[1].bank:validation.required", "means[1].date:validation.required");

        request = school.request(school.family, List.of(cash("10.000")), List.of(line(tuition, "10.001", "280.000")));
        assertThat(StudentCalls.errors(school.record(request, SECRETARY_A1)))
                .containsExactly("sharing:payment.sharingMismatch");
        assertThat(StudentCalls.errors(school.api.post(
                        account(ESTABLISHMENT_A1, school.family) + "/sharing-proposals",
                        Map.of(
                                "means",
                                List.of(Map.of("method", "CASH", "amount", "10.000")),
                                "sharing",
                                List.of(Map.of("installmentId", tuition, "amount", "10.001"))),
                        SECRETARY_A1,
                        ORG_A)))
                .containsExactly("sharing:payment.sharingMismatch");

        request = school.request(school.family, List.of(), List.of());
        assertProblem(school.record(request, SECRETARY_A1), HttpStatus.BAD_REQUEST, "request.invalid");
        request = school.request(school.family, List.of(cash("1.5")), List.of());
        assertProblem(school.record(request, SECRETARY_A1), HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(school.count("SELECT count(*) FROM payment")).isZero();
        assertThat(school.count("SELECT count(*) FROM receipt_counter")).isZero();
    }

    // AC-1: installments of this establishment only; AC-8, AC-15: too high, or changed since it was read
    @Test
    void record_wrongInstallments_refused() {
        UUID other = otherSchoolInstallment();
        Map<String, Object> request = school.request(
                school.family, List.of(cash("10.000")), List.of(line(other.toString(), "10.000", "280.000")));
        assertThat(StudentCalls.errors(school.record(request, SECRETARY_A1)))
                .containsExactly("sharing[0].installmentId:payment.otherEstablishment");
        // of another family of the school
        UUID stranger = school.family();
        UUID child = school.child(stranger, "00200", "Aya", "آية");
        school.enroll(child, school.year, school.level);
        String theirs = school.installment(child, "TUITION", "2026-10").toString();
        request = school.request(school.family, List.of(cash("10.000")), List.of(line(theirs, "10.000", "280.000")));
        assertProblem(school.record(request, SECRETARY_A1), HttpStatus.CONFLICT, "resource.conflict");

        String tuition = school.installment(school.child1, "TUITION", "2026-09").toString();
        request = school.request(school.family, List.of(cash("300.000")), List.of(line(tuition, "280.001", "280.000")));
        MvcTestResult tooHigh = school.record(request, SECRETARY_A1);
        assertProblem(tooHigh, HttpStatus.CONFLICT, "payment.exceedsInstallment");
        assertThat(StudentCalls.errors(tooHigh)).containsExactly("sharing[0]:payment.exceedsInstallment");
        request = school.request(school.family, List.of(cash("300.000")), List.of(line(tuition, "10.000", "279.999")));
        assertProblem(school.record(request, SECRETARY_A1), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(school.count("SELECT count(*) FROM payment")).isZero();
        assertThat(fixture.auditRows("payment.recorded"))
                .hasSize(4)
                .allSatisfy(row -> assertThat(row).containsEntry("outcome", "error"));
    }

    // AC-11: never in the future; 7 days back, or the first billing month for OWNER and DIRECTOR
    @Test
    void record_paymentDate_byRole() {
        assertThat(school.account(SECRETARY_A1).get("earliestPaymentDate").asString())
                .isEqualTo("2026-09-13");
        assertThat(school.account(DIRECTOR_A1).get("earliestPaymentDate").asString())
                .isEqualTo("2026-09-01");
        assertDate(DAY.plusDays(1), OWNER_A, false);
        assertDate(LocalDate.of(2026, 9, 12), SECRETARY_A1, false);
        assertDate(LocalDate.of(2026, 9, 12), ACCOUNTANT_A1, false);
        assertDate(LocalDate.of(2026, 8, 31), OWNER_A, false);
        assertDate(LocalDate.of(2026, 9, 13), SECRETARY_A1, true);
        assertDate(LocalDate.of(2026, 9, 1), DIRECTOR_A1, true);
    }

    // The day begins at midnight in Tunis, not in UTC (AC-43, AC-53)
    @Test
    void record_justAfterMidnightInTunis() {
        clock.set(Instant.parse("2026-12-22T23:30:00Z"));

        ok(school.record(school.request(List.of(cash("10.000"))), SECRETARY_A1));

        assertThat(school.count("SELECT count(*) FROM payment WHERE recorded_on = DATE '2026-12-23'"
                        + " AND payment_date = DATE '2026-12-23' AND recorded_at = '2026-12-22T23:30:00Z'"))
                .isEqualTo(1);
    }

    // AC-14: the same cheque, or the same amount and date in the family; a cancelled one does not count
    @Test
    void record_possibleDuplicate_confirmed() {
        JsonNode first = ok(school.record(school.request(List.of(cheque("100.000", "77A", "2026-10-05"))), OWNER_A));
        UUID other = school.family();
        school.child(other, "00300", "Omar", "عمر");

        Map<String, Object> sameCheque = school.request(
                ESTABLISHMENT_A1, other, List.of(means("CHEQUE", "50.000", "biat", "77a", "2026-10-06")));
        MvcTestResult refused = school.record(sameCheque, SECRETARY_A1);
        assertProblem(refused, HttpStatus.CONFLICT, "payment.possibleDuplicate");
        JsonNode duplicate = Json.body(refused).get("duplicate");
        assertThat(duplicate.get("reason").asString()).isEqualTo("SAME_CHEQUE");
        assertThat(duplicate.get("paymentId").asString()).isEqualTo(id(first).toString());
        assertThat(duplicate.get("receipt").get("number").asInt()).isEqualTo(1);
        sameCheque.put("confirmPossibleDuplicate", true);
        ok(school.record(sameCheque, SECRETARY_A1));

        Map<String, Object> sameAmount = school.request(List.of(cash("100.000")));
        assertThat(Json.body(school.record(sameAmount, SECRETARY_A1))
                        .get("duplicate")
                        .get("reason")
                        .asString())
                .isEqualTo("SAME_AMOUNT_AND_DATE");
        ok(school.cancel(school.payment(first), OWNER_A));
        ok(school.record(school.request(List.of(cash("100.000"))), SECRETARY_A1));
    }

    // AC-13: sent again: the same payment; an amount changed after a timeout is not lost in silence
    @Test
    void record_sameKey_samePayment_otherContent_409() {
        Map<String, Object> request = school.request(List.of(cash("100.000")));
        JsonNode first = ok(school.record(request, SECRETARY_A1));
        // also a week later, when the date is not allowed any more
        clock.set(DAY.plusDays(20));
        assertThat(id(ok(school.record(request, SECRETARY_A1)))).isEqualTo(id(first));
        request.put("confirmPossibleDuplicate", true);
        assertThat(id(ok(school.record(request, SECRETARY_A1)))).isEqualTo(id(first));

        request.put("means", List.of(cash("100.001")));
        assertProblem(school.record(request, SECRETARY_A1), HttpStatus.CONFLICT, "payment.keyReused");
        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM receipt")).isEqualTo(1);
        assertThat(fixture.auditRows("payment.recorded"))
                .filteredOn(row -> "ok".equals(row.get("outcome")))
                .hasSize(1);
    }

    // AC-43: a number needs a school year; AC-42: one series per year, by the day of recording
    @Test
    void record_receiptYear() {
        ok(school.record(school.request(List.of(cash("1.000"))), OWNER_A));
        UUID next = school.year(ESTABLISHMENT_A1, 2027);
        clock.set(LocalDate.of(2027, 8, 20));
        JsonNode summer = ok(school.record(school.request(List.of(cash("2.000"))), OWNER_A));
        assertThat(summer.get("receipt").get("academicYearLabel").asString()).isEqualTo("2026-2027");
        assertThat(summer.get("receipt").get("number").asInt()).isEqualTo(2);
        clock.set(LocalDate.of(2027, 9, 15));
        // AC-12: installments of a year that has ended
        JsonNode autumn = ok(school.record(school.request(List.of(cash("3.000"))), OWNER_A));
        assertThat(autumn.get("receipt").get("academicYearLabel").asString()).isEqualTo("2027-2028");
        assertThat(autumn.get("receipt").get("number").asInt()).isEqualTo(1);
        assertThat(autumn.get("means")
                        .get(0)
                        .get("lines")
                        .get(0)
                        .get("periodKey")
                        .asString())
                .isEqualTo("ONCE");
        // a year with a receipt cannot be deleted
        assertProblem(
                school.api.delete(
                        "/api/v1/establishments/" + ESTABLISHMENT_A1 + "/academic-years/" + next + "?version=0",
                        OWNER_A,
                        ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.inUse");

        UUID family = school.family();
        school.child(
                family,
                ESTABLISHMENT_A2,
                "00400",
                new com.myschool.student.PersonNames("Ben Salah", "Ines", null, null));
        Map<String, Object> request = school.request(family, List.of(cash("1.000")), List.of());
        assertProblem(
                school.api.post(payments(ESTABLISHMENT_A2), request, OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "payment.academicYearMissing");
    }

    // ------------------------------------------------------------------------------------- credit

    // AC-10, AC-24, AC-25: a payment before the plan is active is credit; used later, cashed money first
    @Test
    void credit_madeThenUsed() {
        school.openEmpty();
        school.family = school.family();
        school.child1 = school.child(school.family, "00131", "Meriem", "مريم");
        school.enrolled(school.child1, LocalDate.of(2026, 9, 15));
        JsonNode draft = school.account(SECRETARY_A1);
        assertThat(draft.get("installments")).isEmpty();
        assertThat(draft.get("inactivePlanYears").get(0).asString()).isEqualTo("2026-2027");

        JsonNode payment = ok(school.record(
                school.request(
                        List.of(cheque("100.000", "9", "2026-11-05"), bill("60.000", "2026-10-05"), cash("200.000"))),
                SECRETARY_A1));
        assertThat(payment.get("credit").asString()).isEqualTo("360.000");
        assertThat(payment.get("balance").get("refundableCredit").asString()).isEqualTo("200.000");
        school.activate();
        JsonNode account = school.account(SECRETARY_A1);
        assertThat(account.get("inactivePlanYears")).isEmpty();
        assertThat(actions(account)).containsExactly("RECORD_PAYMENT", "USE_CREDIT");
        JsonNode registration = account.get("installments").get(0);
        JsonNode tuition = account.get("installments").get(1);
        assertThat(registration.get("kind").asString()).isEqualTo("REGISTRATION");

        UUID key = UUID.randomUUID();
        List<Map<String, Object>> sharing = List.of(line(tuition, "80.000"), line(registration, "150.000"));
        JsonNode after = ok(school.useCredit(key, sharing, SECRETARY_A1));
        // registration first: cash; then 50 of cash and 30 of the traite, which is due before the cheque
        assertThat(after.get("balance").get("paid").asString()).isEqualTo("200.000");
        assertThat(after.get("balance").get("covered").asString()).isEqualTo("30.000");
        assertThat(after.get("balance").get("credit").asString()).isEqualTo("130.000");
        assertThat(after.get("balance").get("refundableCredit").asString()).isEqualTo("0.000");
        // the same click again uses nothing more
        assertThat(ok(school.useCredit(key, sharing, SECRETARY_A1)).get("balance"))
                .isEqualTo(after.get("balance"));
        assertThat(school.count("SELECT count(*) FROM receipt")).isEqualTo(1);

        JsonNode seen = ok(school.api.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), OWNER_A, ORG_A));
        assertThat(seen.get("credit").asString()).isEqualTo("130.000");
        assertThat(seen.get("means").get(1).get("lines")).isEmpty();
        assertThat(seen.get("means")
                        .get(1)
                        .get("creditUses")
                        .get(0)
                        .get("lines")
                        .get(0)
                        .get("amount")
                        .asString())
                .isEqualTo("30.000");
        assertThat(seen.get("means").get(2).get("creditUses").get(0).get("lines"))
                .hasSize(2);
        assertThat(elements(seen.get("history")).stream()
                        .map(item -> item.get("type").asString()))
                .containsExactlyInAnyOrder("RECORDED", "CREDIT_USED");

        JsonNode now = school.account(SECRETARY_A1);
        JsonNode rest = now.get("installments").get(0);
        assertProblem(
                school.useCredit(UUID.randomUUID(), List.of(line(rest, "130.001")), SECRETARY_A1),
                HttpStatus.CONFLICT,
                "creditUse.exceedsCredit");
        assertProblem(
                school.useCredit(UUID.randomUUID(), List.of(line(tuition, "1.000")), SECRETARY_A1),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertThat(fixture.auditRows("credit.used"))
                .filteredOn(row -> "ok".equals(row.get("outcome")))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("context_type", "FAMILY")
                        .containsEntry("context_id", school.family));
    }

    // ------------------------------------------------------------------------------------- list

    // AC-40: names, matricule, number, filters; a cancelled payment stays
    @Test
    void list_searchAndFilters() {
        JsonNode first = ok(school.record(school.request(exampleMeans()), SECRETARY_A1));
        UUID other = school.family();
        school.child(other, "00300", "Omar", "عمر");
        JsonNode second = ok(school.record(
                school.request(ESTABLISHMENT_A1, other, List.of(transfer("40.000", "V", "2026-09-20"))), OWNER_A));
        ok(school.cancel(school.payment(second), OWNER_A));

        assertThat(found("")).containsExactly(id(second), id(first));
        assertThat(found("?q=meriem")).containsExactly(id(first));
        assertThat(found("?q=" + "ياسين")).containsExactly(id(first));
        assertThat(found("?q=00300")).containsExactly(id(second));
        assertThat(found("?q=00001")).containsExactly(id(first));
        assertThat(found("?q=2026-2027 / 00002")).containsExactly(id(second));
        assertThat(found("?q=2025-2026 / 00002")).isEmpty();
        assertThat(found("?q=testeur")).hasSize(2);
        assertThat(found("?q=100%25")).isEmpty();
        assertThat(found("?method=CHEQUE")).containsExactly(id(first));
        assertThat(found("?status=CANCELLED")).containsExactly(id(second));
        assertThat(found("?status=TO_CASH")).containsExactly(id(first));
        assertThat(found("?person=" + OWNER_A.id())).containsExactly(id(second));
        assertThat(found("?family=" + other)).containsExactly(id(second));
        assertThat(found("?from=2026-09-21")).isEmpty();
        assertThat(found("?from=2026-09-20&to=2026-09-20&sort=paymentDate,asc")).hasSize(2);
        assertThat(found("?page=1&size=1")).containsExactly(id(first));

        JsonNode page = school.get(payments(ESTABLISHMENT_A1), ACCOUNTANT_A1);
        assertThat(page.get("page").get("totalElements").asInt()).isEqualTo(2);
        assertThat(page.get("people")).hasSize(2);
        JsonNode item = page.get("content").get(1);
        assertThat(item.get("methods").toString())
                .isEqualTo("[{\"method\":\"CASH\",\"count\":1},{\"method\":\"CHEQUE\",\"count\":2}]");
        assertThat(item.get("family").get("students")).hasSize(2);
        JsonNode cancelled = school.get(payments(ESTABLISHMENT_A1) + "/" + id(second), OWNER_A);
        assertThat(cancelled.get("status").asString()).isEqualTo("CANCELLED");
        assertThat(cancelled.get("cancellation").get("samePerson").asBoolean()).isTrue();
        assertThat(cancelled.get("credit").asString()).isEqualTo("0.000");
        assertProblem(
                school.api.get(payments(ESTABLISHMENT_A1) + "?size=101", OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        assertProblem(
                school.api.get(payments(ESTABLISHMENT_A1) + "?sort=total,asc", OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        assertProblem(
                school.api.get(PaymentSchool.accounts(ESTABLISHMENT_A1) + "?q=a", OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
    }

    // AC-57: a role without money
    @Test
    void access_teacher_403() {
        for (String uri : List.of(
                payments(ESTABLISHMENT_A1),
                account(ESTABLISHMENT_A1, school.family),
                PaymentSchool.accounts(ESTABLISHMENT_A1) + "?q=meriem")) {
            assertProblem(school.api.get(uri, TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
        Map<String, Object> request = school.request(List.of(cash("1.000")));
        assertProblem(school.record(request, TEACHER_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                school.useCredit(UUID.randomUUID(), sharingOf(request), TEACHER_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // ------------------------------------------------------------------------------------- F-104 and F-103

    // AC-28, AC-29: any live amount protects the installment: a part, a cheque not cleared, used credit
    @Test
    void feesChange_paidInstallmentsKeepTheirAmount() {
        String october = school.installment(school.child1, "TUITION", "2026-10").toString();
        String november =
                school.installment(school.child1, "TUITION", "2026-11").toString();
        ok(school.record(
                school.request(
                        school.family,
                        List.of(cash("1.000"), cheque("280.000", "5", "2026-11-05")),
                        List.of(line(october, "1.000", "280.000"), line(november, "280.000", "280.000"))),
                SECRETARY_A1));

        ok(school.changePrice("TUITION", "300.000", YearMonth.of(2026, 10)));

        assertThat(amount(october)).isEqualByComparingTo("280.000");
        assertThat(amount(november)).isEqualByComparingTo("280.000");
        assertThat(amount(
                        school.installment(school.child1, "TUITION", "2026-12").toString()))
                .isEqualByComparingTo("300.000");
        // archived: what is paid stays, what is not is cancelled
        ok(archive(school.child1));
        assertThat(school.count(
                        "SELECT count(*) FROM installment WHERE student_id = ? AND status = 'ACTIVE' AND id = ANY"
                                + " (ARRAY[?, ?]::uuid[])",
                        school.child1,
                        october,
                        november))
                .isEqualTo(2);
        assertThat(school.count(
                        "SELECT count(*) FROM installment WHERE student_id = ? AND status = 'ACTIVE'"
                                + " AND period_key > '2026-11' AND period_key < '3'",
                        school.child1))
                .isZero();
    }

    // AC-34, AC-48: a live amount refuses the cancel; a cancelled payment does not, and keeps its copy
    @Test
    void cancelEnrollment_liveAmountOnly() {
        JsonNode payment = school.paid(List.of(cash("150.000")));
        String frozen = content(id(payment));
        JsonNode enrollment = school.get(EnrollmentTestData.enrollments(school.child1), OWNER_A)
                .get("content")
                .get(0);
        String uri = EnrollmentTestData.enrollment(
                        school.child1, UUID.fromString(enrollment.get("id").asString()))
                + "?version=" + enrollment.get("version");
        assertProblem(school.api.delete(uri, OWNER_A, ORG_A), HttpStatus.CONFLICT, "enrollment.inUse");

        ok(school.cancel(school.payment(payment), OWNER_A));
        assertThat(school.api.delete(uri, OWNER_A, ORG_A)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(school.count("SELECT count(*) FROM installment WHERE student_id = ?", school.child1))
                .isZero();
        assertThat(content(id(payment))).isEqualTo(frozen);
        JsonNode line = school.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), OWNER_A)
                .get("means")
                .get(0)
                .get("lines")
                .get(0);
        assertThat(line.get("installmentId").isNull()).isTrue();
        assertThat(line.get("installmentAmount").isNull()).isTrue();
        assertThat(line.get("amount").asString()).isEqualTo("150.000");
        assertThat(line.get("live").asBoolean()).isFalse();
        assertThat(line.get("student").get("matricule").asString()).isEqualTo("00131");
    }

    // AC-36: a payment keeps its family
    @Test
    void deleteFamily_withPayment_inUse() {
        UUID family = school.family();
        UUID child = school.child(family, "00500", "Lina", "لينا");
        school.paid(family, List.of(cash("5.000")));
        school.update("DELETE FROM used_matricule WHERE student_id = ?", child);
        school.update("DELETE FROM student WHERE id = ?", child);

        assertProblem(
                school.api.delete(StudentCalls.family(family) + "?version=0", OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "family.inUse");
        assertThat(school.get(account(ESTABLISHMENT_A1, family), OWNER_A)
                        .get("balance")
                        .get("credit")
                        .asString())
                .isEqualTo("5.000");
    }

    // AC-35: the student moves to another family: what is paid stays paid, credit stays with the family that paid
    @Test
    void studentMovesToAnotherFamily() {
        JsonNode payment = school.paid(List.of(cash("7000.000")));
        assertThat(payment.get("credit").asString()).isEqualTo("570.000");
        UUID other = school.family();
        school.update("UPDATE student SET family_id = ? WHERE id = ?", other, school.child1);

        JsonNode theirs = school.get(account(ESTABLISHMENT_A1, other), OWNER_A);
        assertBalance(theirs.get("balance"), "2950.000", "0.000", "0.000", "0.000");
        assertBalance(school.account(OWNER_A).get("balance"), "3480.000", "0.000", "0.000", "570.000");
        // the payment is still found by the name of the student it paid for
        assertThat(found("?q=meriem")).containsExactly(id(payment));
    }

    // ------------------------------------------------------------------------------------- audit, logs, speed

    // AC-59: context = the family; no name, amount, number or reason anywhere
    @Test
    void auditAndLogs_noPersonalData(CapturedOutput output) {
        List<Map<String, Object>> means = List.of(means("CHEQUE", "123.456", "Banque Zeta", "N987654", "2026-10-05"));
        means.getFirst().put("holderName", "Zoubeida Test");
        Map<String, Object> request = school.request(means);
        JsonNode payment = ok(school.record(request, SECRETARY_A1));
        request.put("means", List.of(cash("123.456")));
        school.record(request, SECRETARY_A1);
        request.put("idempotencyKey", UUID.randomUUID());
        request.put("sharing", List.of());
        school.record(request, SECRETARY_A1);
        found("?q=meriem");
        school.get(PaymentSchool.accounts(ESTABLISHMENT_A1) + "?q=meriem", SECRETARY_A1);

        List<Map<String, Object>> rows = fixture.auditRows("payment.recorded");
        assertThat(rows).hasSize(3);
        assertThat(rows.stream()
                        .filter(row -> "ok".equals(row.get("outcome")))
                        .findFirst()
                        .orElseThrow())
                .containsEntry("target_type", "PAYMENT")
                .containsEntry("target_id", id(payment))
                .containsEntry("context_type", "FAMILY")
                .containsEntry("context_id", school.family);
        List<String> personal =
                List.of("123.456", "Zeta", "987654", "Zoubeida", "Meriem", "meriem", "مريم", "Ben Salah", "Testeur");
        for (String value : personal) {
            assertThat(rows.toString()).doesNotContain(value);
            assertThat(output.getAll()).doesNotContain(value);
        }
        // the Historique of the family
        assertThat(school.get(StudentCalls.family(school.family) + "/history-events", OWNER_A)
                        .get("content")
                        .toString())
                .contains("payment.recorded");
    }

    // AC-61: 20 means and 120 installments in less than 2 seconds
    @Test
    void record_twentyMeansAndManyInstallments_fast() {
        UUID family = school.family();
        for (int i = 0; i < 6; i++) {
            UUID child = school.child(family, "006%02d".formatted(i), "Enfant", "طفل");
            school.enroll(child, school.year, school.level);
            school.subscribe(YearMonth.of(2026, 9), child);
        }
        school.paid(List.of(cash("1.000"))); // warm
        List<Map<String, Object>> means = new ArrayList<>(List.of(cash("1500.000")));
        for (int i = 1; i < 20; i++) {
            means.add(cheque(
                    "1100.000",
                    "C" + i,
                    LocalDate.of(2026, 9, 5).plusMonths(i % 9).toString()));
        }
        Map<String, Object> request = school.request(ESTABLISHMENT_A1, family, means);
        assertThat(sharingOf(request)).hasSizeGreaterThanOrEqualTo(120);

        Instant start = Instant.now();
        MvcTestResult result = school.record(request, SECRETARY_A1);
        Duration taken = Duration.between(start, Instant.now());

        ok(result);
        assertThat(taken).isLessThan(Duration.ofSeconds(2));
    }

    // ---------------------------------------------------------------------------------- helpers

    private static UUID id(JsonNode node) {
        return UUID.fromString(node.get("id").asString());
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> sharingOf(Map<String, Object> request) {
        return (List<Map<String, Object>>) request.get("sharing");
    }

    private static void assertBalance(JsonNode balance, String paid, String covered, String left, String credit) {
        assertThat(balance.get("paid").asString()).as("paid").isEqualTo(paid);
        assertThat(balance.get("covered").asString()).as("covered").isEqualTo(covered);
        assertThat(balance.get("left").asString()).as("left").isEqualTo(left);
        assertThat(balance.get("credit").asString()).as("credit").isEqualTo(credit);
    }

    private static List<String> actions(JsonNode account) {
        return elements(account.get("allowedActions")).stream()
                .map(JsonNode::asString)
                .toList();
    }

    /** Lines of a means as in the table of the spec: due date, child, amount. */
    private static List<String> byDueDate(JsonNode payment, int means) {
        Map<String, BigDecimal> sums = new java.util.TreeMap<>();
        elements(payment.get("means").get(means).get("lines"))
                .forEach(line -> sums.merge(
                        line.get("dueDate").asString() + " "
                                + line.get("student")
                                        .get("matricule")
                                        .asString()
                                        .substring(2),
                        new BigDecimal(line.get("amount").asString()),
                        BigDecimal::add));
        return sums.entrySet().stream()
                .map(entry -> entry.getKey() + " " + entry.getValue())
                .toList();
    }

    private void assertDate(LocalDate date, TestUser user, boolean allowed) {
        Map<String, Object> request = school.request(List.of(cash("1.000")));
        request.put("paymentDate", date);
        MvcTestResult result = school.record(request, user);
        if (allowed) {
            ok(result);
        } else {
            assertThat(StudentCalls.errors(result))
                    .as(date + " " + user.displayName())
                    .containsExactly("paymentDate:payment.dateNotAllowed");
        }
    }

    private List<UUID> found(String query) {
        return elements(school.get(payments(ESTABLISHMENT_A1) + query, OWNER_A).get("content")).stream()
                .map(PaymentIT::id)
                .toList();
    }

    private String content(UUID paymentId) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT content::text FROM receipt WHERE payment_id = ?")
                .param(paymentId)
                .query(String.class)
                .single());
    }

    private BigDecimal amount(String installmentId) {
        return school.amount("SELECT amount FROM installment WHERE id = ?::uuid", installmentId);
    }

    private MvcTestResult archive(UUID student) {
        long version = school.get(StudentCalls.student(student), OWNER_A)
                .get("version")
                .asLong();
        return school.api.post(
                StudentCalls.student(student) + "/archive",
                Map.of("version", version, "archivedOn", DAY, "reason", "LEFT"),
                OWNER_A,
                ORG_A);
    }

    /** A child of the same family in A2, with its fees there. */
    private UUID otherSchoolInstallment() {
        clock.set(PaymentSchool.OPENING);
        UUID year = school.year(ESTABLISHMENT_A2, 2026);
        UUID level =
                new EnrollmentTestData(fixture).level(ORG_A, ESTABLISHMENT_A2, year, CatalogIds.PREPARATORY_7, "7B");
        school.plan(ESTABLISHMENT_A2, year, level);
        school.activate(ESTABLISHMENT_A2, year);
        UUID child = school.child(
                school.family,
                ESTABLISHMENT_A2,
                "00188",
                new com.myschool.student.PersonNames("Ben Salah", "Ines", "بن صالح", "إيناس"));
        school.enroll(child, year, level);
        clock.set(DAY);
        return school.installment(child, "TUITION", "2026-10");
    }
}
