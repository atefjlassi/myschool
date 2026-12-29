package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.DAY;
import static com.myschool.testsupport.PaymentSchool.account;
import static com.myschool.testsupport.PaymentSchool.bill;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.exampleMeans;
import static com.myschool.testsupport.PaymentSchool.line;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.PaymentSchool.payments;
import static com.myschool.testsupport.PaymentSchool.transfer;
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

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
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

/** F-105 part B: cheques, credit, refund, cancellation, and the effect of each before confirming. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class MoneyActionsIT {

    private static final LocalDate REJECTION = LocalDate.of(2026, 10, 8);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    // ------------------------------------------------------------------------------------- the example

    // The whole example of the spec, to the millime, on its four days (AC-7, AC-9, AC-16, AC-20, AC-23, AC-38)
    @Test
    void example_fourDays() {
        assertBalance("0.000", "0.000", "6430.000", "0.000", "0.000");
        JsonNode first = ok(school.record(school.request(exampleMeans()), SECRETARY_A1));
        assertBalance("900.000", "1322.000", "4208.000", "0.000", "0.000");

        clock.set(REJECTION);
        JsonNode effect = effect(meansEffect("REJECT_MEANS", first, 1), ACCOUNTANT_A1);
        assertThat(elements(effect.get("dueAgain")).stream()
                        .map(item -> item.get("installment").get("dueDate").asString() + " "
                                + item.get("amount").asString() + " "
                                + item.get("installment").get("label").asString()))
                .containsExactly(
                        "2026-10-05 212.000 LATE",
                        "2026-10-05 252.000 LATE",
                        "2026-10-05 90.000 LATE",
                        "2026-11-05 68.000 PARTIAL");
        JsonNode rejected = same(effect, () -> school.status(first, 1, "reject", REJECTION, ACCOUNTANT_A1));
        assertBalance("900.000", "700.000", "4830.000", "0.000", "0.000");
        assertThat(rejected.get("status").asString()).isEqualTo("MEANS_REJECTED");
        assertThat(rejected.get("total").asString()).isEqualTo("2222.000");
        assertThat(rejected.get("means").get(1).get("rejectionReason").asString())
                .isEqualTo("NOT_ENOUGH_MONEY");
        assertThat(elements(rejected.get("means").get(1).get("lines")))
                .hasSize(4)
                .allSatisfy(item -> assertThat(item.get("live").asBoolean()).isFalse());
        // the other means did not move
        assertThat(rejected.get("means").get(0).get("lines"))
                .isEqualTo(first.get("means").get(0).get("lines"));
        assertThat(rejected.get("means").get(2).get("lines"))
                .isEqualTo(first.get("means").get(2).get("lines"));
        JsonNode account = school.account(SECRETARY_A1);
        assertThat(account.get("dueToday").asString()).isEqualTo("554.000");

        clock.set(LocalDate.of(2026, 10, 12));
        JsonNode second = ok(school.record(school.request(List.of(cash("622.000"))), SECRETARY_A1));
        assertThat(second.get("receipt").get("number").asInt()).isEqualTo(2);
        assertThat(elements(second.get("means").get(0).get("lines")).stream()
                        .map(item -> item.get("dueDate").asString() + " "
                                + item.get("amount").asString()))
                .containsExactlyInAnyOrder(
                        "2026-10-05 212.000", "2026-10-05 252.000", "2026-10-05 90.000", "2026-11-05 68.000");
        assertBalance("1522.000", "700.000", "4208.000", "0.000", "0.000");
    }

    // ------------------------------------------------------------------------------------- cheques

    // AC-19, AC-21, AC-22: the steps of one cheque, its history, and the dates
    @Test
    void cheque_clearPutBackReturn() {
        JsonNode payment = school.paid(List.of(cash("832.000"), cheque("100.000", "7", "2026-10-05")));
        assertThat(actions(payment.get("means").get(1))).containsExactly("CLEAR", "REJECT", "DEPOSIT", "RETURN");
        assertThat(actions(payment.get("means").get(0))).isEmpty();
        clock.set(REJECTION);
        for (LocalDate wrong : List.of(REJECTION.plusDays(1), DAY.minusDays(1))) {
            assertThat(StudentCalls.errors(school.status(payment, 1, "clear", wrong, OWNER_A)))
                    .containsExactly("date:validation.invalid");
        }

        JsonNode cleared = same(
                effect(meansEffect("CLEAR_MEANS", payment, 1), ACCOUNTANT_A1),
                () -> school.status(payment, 1, "clear", REJECTION, ACCOUNTANT_A1));
        assertThat(cleared.get("status").asString()).isEqualTo("CASHED");
        assertBalance("932.000", "0.000", "5498.000", "0.000", "0.000");
        assertThat(actions(cleared.get("means").get(1))).as("accountant").isEmpty();
        assertThat(actions(school.payment(payment).get("means").get(1))).containsExactly("PUT_BACK");
        assertProblem(
                school.status(payment, 1, "reject", REJECTION, OWNER_A), HttpStatus.CONFLICT, "cheque.invalidStatus");
        assertThat(effect(meansEffect("REJECT_MEANS", payment, 1), OWNER_A)
                        .get("blockedBy")
                        .asString())
                .isEqualTo("cheque.invalidStatus");

        same(
                effect(meansEffect("PUT_BACK_MEANS", payment, 1), DIRECTOR_A1),
                () -> school.status(payment, 1, "put-back", null, DIRECTOR_A1));
        assertBalance("832.000", "100.000", "5498.000", "0.000", "0.000");
        JsonNode returned = same(
                effect(meansEffect("RETURN_MEANS", payment, 1), DIRECTOR_A1),
                () -> school.status(payment, 1, "return", REJECTION, DIRECTOR_A1));
        assertThat(returned.get("status").asString()).isEqualTo("MEANS_RETURNED");
        assertThat(returned.get("means").get(1).get("returnReason").asString()).isEqualTo("Motif secret");
        assertThat(history(returned))
                .containsExactly("CHEQUE_RETURNED", "CHEQUE_PUT_BACK", "CHEQUE_CLEARED", "RECORDED");
        // cash has no status; a stale version is a conflict
        assertProblem(
                school.status(payment, 0, "clear", REJECTION, OWNER_A), HttpStatus.CONFLICT, "cheque.invalidStatus");
        assertProblem(
                school.api.post(
                        payments(ESTABLISHMENT_A1) + "/" + id(payment) + "/means/"
                                + id(payment.get("means").get(1)) + "/put-back",
                        Map.of("version", payment.get("version").asLong()),
                        OWNER_A,
                        ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertProblem(
                school.api.post(
                        payments(ESTABLISHMENT_A1) + "/" + id(payment) + "/means/" + UUID.randomUUID() + "/put-back",
                        Map.of("version", returned.get("version").asLong()),
                        OWNER_A,
                        ORG_A),
                HttpStatus.NOT_FOUND,
                "paymentMeans.notFound");
    }

    // AC-22: put back after the installments were paid another way: that part is credit. A second rejection shows the
    // lines of the second time only
    @Test
    void putBack_paidAnotherWay_thenRejectedAgain() {
        JsonNode payment = ok(school.record(school.request(exampleMeans()), OWNER_A));
        ok(school.status(payment, 1, "reject", DAY, OWNER_A));
        school.paid(List.of(cash("500.000")));

        JsonNode effect = effect(meansEffect("PUT_BACK_MEANS", payment, 1), OWNER_A);
        // 622 less the 500 paid in cash
        assertThat(sum(effect.get("pays"))).isEqualByComparingTo("122.000");
        JsonNode back = same(effect, () -> school.status(payment, 1, "put-back", null, OWNER_A));
        assertThat(back.get("means").get(1).get("credit").asString()).isEqualTo("500.000");
        assertThat(sum(back.get("means").get(1).get("lines"))).isEqualByComparingTo("122.000");
        assertBalance("1400.000", "822.000", "4208.000", "500.000", "0.000");

        JsonNode again = ok(school.status(payment, 1, "reject", DAY, OWNER_A));
        assertThat(sum(again.get("means").get(1).get("lines"))).isEqualByComparingTo("122.000");
        assertThat(elements(again.get("means").get(1).get("lines")))
                .allSatisfy(item -> assertThat(item.get("live").asBoolean()).isFalse());
        assertThat(history(again)).containsExactly("CHEQUE_REJECTED", "CHEQUE_PUT_BACK", "CHEQUE_REJECTED", "RECORDED");
        // back again: exactly what the second rejection released
        JsonNode third = ok(school.status(payment, 1, "put-back", null, OWNER_A));
        assertThat(sum(third.get("means").get(1).get("lines"))).isEqualByComparingTo("122.000");
        assertSums();
    }

    // ------------------------------------------------------------------------------------- cancel

    // AC-37, AC-38: the whole payment, what its credit paid later too; the number stays
    @Test
    void cancel_withCreditUsedLater() {
        JsonNode payment = ok(school.record(
                school.request(school.family, List.of(cash("500.000"), cheque("50.000", "8", "2026-10-05")), List.of()),
                SECRETARY_A1));
        String use = useCredit("520.000");
        JsonNode seen = school.payment(payment);
        assertThat(history(seen)).containsExactlyInAnyOrder("CREDIT_USED", "RECORDED");
        assertThat(seen.get("credit").asString()).isEqualTo("30.000");
        assertThat(seen.get("version").asLong())
                .isGreaterThan(payment.get("version").asLong());
        assertProblem(school.cancel(payment, SECRETARY_A1), HttpStatus.FORBIDDEN, "auth.forbidden");

        JsonNode effect = effect(Map.of("action", "CANCEL_PAYMENT", "paymentId", id(payment)), DIRECTOR_A1);
        assertThat(sum(effect.get("dueAgain"))).isEqualByComparingTo("520.000");
        JsonNode cancelled = same(effect, () -> school.cancel(payment, DIRECTOR_A1));

        assertBalance("0.000", "0.000", "6430.000", "0.000", "0.000");
        assertThat(cancelled.get("status").asString()).isEqualTo("CANCELLED");
        assertThat(cancelled.get("cancellation").get("samePerson").asBoolean()).isFalse();
        assertThat(cancelled.get("receipt")).isEqualTo(payment.get("receipt"));
        assertThat(actions(cancelled)).isEmpty();
        assertThat(actions(cancelled.get("means").get(1))).isEmpty();
        assertThat(sum(cancelled.get("means").get(0).get("creditUses").get(0).get("lines")))
                .isEqualByComparingTo("500.000");
        assertThat(cancelled
                        .get("means")
                        .get(0)
                        .get("creditUses")
                        .get(0)
                        .get("canUndo")
                        .asBoolean())
                .isFalse();
        assertProblem(school.cancel(payment, OWNER_A), HttpStatus.CONFLICT, "payment.cancelled");
        assertProblem(school.status(payment, 1, "reject", DAY, OWNER_A), HttpStatus.CONFLICT, "payment.cancelled");
        for (Map<String, Object> request : List.of(
                Map.<String, Object>of("action", "CANCEL_PAYMENT", "paymentId", id(payment)),
                meansEffect("CLEAR_MEANS", payment, 1))) {
            assertThat(effect(request, OWNER_A).get("blockedBy").asString()).isEqualTo("payment.cancelled");
        }
        // nothing is left to undo
        assertProblem(school.undoUse(use, OWNER_A), HttpStatus.CONFLICT, "creditUse.undone");
    }

    // ------------------------------------------------------------------------------------- credit

    // AC-25, AC-26: the same proposal, then undone as one click
    @Test
    void creditUse_previewUseUndo() {
        JsonNode payment = ok(school.record(
                school.request(school.family, List.of(cash("100.000"), bill("80.000", "2026-12-05")), List.of()),
                OWNER_A));
        Map<String, Object> request = Map.of("action", "USE_CREDIT", "familyId", school.family, "amount", "160.000");
        JsonNode effect = effect(request, SECRETARY_A1);
        assertThat(sum(effect.get("pays"))).isEqualByComparingTo("160.000");
        Map<String, Object> tooMuch = Map.of("action", "USE_CREDIT", "familyId", school.family, "amount", "180.001");
        assertThat(effect(tooMuch, SECRETARY_A1).get("blockedBy").asString()).isEqualTo("creditUse.exceedsCredit");
        JsonNode pays = effect.get("pays").get(0);
        Map<String, Object> byHand = new HashMap<>(Map.of("action", "USE_CREDIT", "familyId", school.family));
        byHand.put("sharing", List.of(Map.of("installmentId", id(pays.get("installment")), "amount", "150.001")));
        assertThat(effect(byHand, SECRETARY_A1).get("blockedBy").asString()).isEqualTo("payment.exceedsInstallment");

        UUID key = UUID.randomUUID();
        List<Map<String, Object>> sharing = elements(effect.get("pays")).stream()
                .map(item -> line(item.get("installment"), item.get("amount").asString()))
                .toList();
        same(effect, () -> school.useCredit(key, sharing, SECRETARY_A1));
        assertBalance("100.000", "60.000", "6270.000", "20.000", "0.000");
        // the same key with another content is never a silent repeat
        assertProblem(
                school.useCredit(key, sharing.subList(0, 1), SECRETARY_A1), HttpStatus.CONFLICT, "payment.keyReused");
        ok(school.useCredit(key, sharing, SECRETARY_A1));
        assertBalance("100.000", "60.000", "6270.000", "20.000", "0.000");

        JsonNode use =
                school.payment(payment).get("means").get(0).get("creditUses").get(0);
        assertThat(use.get("canUndo").asBoolean()).isTrue();
        assertThat(school.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), SECRETARY_A1)
                        .get("means")
                        .get(0)
                        .get("creditUses")
                        .get(0)
                        .get("canUndo")
                        .asBoolean())
                .isFalse();
        assertProblem(school.undoUse(id(use), ACCOUNTANT_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        same(
                effect(Map.of("action", "UNDO_CREDIT_USE", "creditUseId", id(use)), DIRECTOR_A1),
                () -> school.undoUse(id(use), DIRECTOR_A1));
        assertBalance("0.000", "0.000", "6430.000", "180.000", "100.000");
        assertProblem(school.undoUse(id(use), DIRECTOR_A1), HttpStatus.CONFLICT, "creditUse.undone");
        assertThat(effect(Map.of("action", "UNDO_CREDIT_USE", "creditUseId", id(use)), DIRECTOR_A1)
                        .get("blockedBy")
                        .asString())
                .isEqualTo("creditUse.undone");
        JsonNode undone = school.payment(payment);
        assertThat(history(undone)).containsExactlyInAnyOrder("CREDIT_USE_UNDONE", "CREDIT_USED", "RECORDED");
        assertThat(undone.get("means").get(0).get("creditUses")).isEmpty();
    }

    // ------------------------------------------------------------------------------------- refund

    // AC-27, AC-39: cashed money only, oldest payment first; then cheque.refunded and payment.refunded
    @Test
    void refund_thenBlockedActions_thenCancelled() {
        JsonNode first = ok(school.record(
                school.request(school.family, List.of(cheque("60.000", "9", "2026-09-19")), List.of()), OWNER_A));
        assertThat(allowed(OWNER_A)).doesNotContain("REFUND");
        ok(school.status(first, 0, "clear", DAY, OWNER_A));
        JsonNode second = ok(school.record(
                school.request(
                        school.family,
                        List.of(transfer("40.000", "V", "2026-09-20"), cheque("500.000", "10", "2026-10-05")),
                        List.of()),
                OWNER_A));
        assertThat(allowed(DIRECTOR_A1)).contains("REFUND");
        assertThat(allowed(ACCOUNTANT_A1)).doesNotContain("REFUND");
        assertThat(actions(school.payment(second))).containsExactly("CANCEL", "REFUND_CREDIT");

        assertProblem(
                school.refund(school.refundRequest("100.001", "CASH"), OWNER_A),
                HttpStatus.CONFLICT,
                "refund.exceedsCredit");
        Map<String, Object> request = school.refundRequest("70.000", "CASH");
        assertProblem(school.refund(request, ACCOUNTANT_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        Map<String, Object> late = school.refundRequest("1.000", "CASH");
        late.put("refundDate", DAY.plusDays(1));
        assertThat(StudentCalls.errors(school.refund(late, OWNER_A))).containsExactly("refundDate:validation.invalid");
        JsonNode refund = same(
                effect(Map.of("action", "REFUND", "familyId", school.family, "amount", "70.000"), DIRECTOR_A1),
                () -> school.refund(request, DIRECTOR_A1));
        assertBalance("0.000", "0.000", "6430.000", "530.000", "30.000");
        assertThat(refund.get("canCancel").asBoolean()).isTrue();
        // oldest payment first
        assertThat(school.payment(first).get("credit").asString()).isEqualTo("0.000");
        assertThat(school.payment(second).get("means").get(0).get("credit").asString())
                .isEqualTo("30.000");

        // sent again: the same refund; another content: refused
        assertThat(id(ok(school.refund(request, DIRECTOR_A1)))).isEqualTo(id(refund));
        request.put("amount", "1.000");
        assertProblem(school.refund(request, DIRECTOR_A1), HttpStatus.CONFLICT, "payment.keyReused");
        assertThat(school.count("SELECT count(*) FROM refund")).isEqualTo(1);

        assertProblem(school.status(first, 0, "put-back", null, OWNER_A), HttpStatus.CONFLICT, "cheque.refunded");
        assertProblem(school.cancel(second, OWNER_A), HttpStatus.CONFLICT, "payment.refunded");
        for (JsonNode blocked : List.of(
                effect(meansEffect("PUT_BACK_MEANS", first, 0), OWNER_A),
                effect(Map.of("action", "CANCEL_PAYMENT", "paymentId", id(second)), OWNER_A))) {
            assertThat(blocked.get("blockedBy").asString()).endsWith(".refunded");
            assertThat(id(blocked.get("blockingRefunds").get(0))).isEqualTo(id(refund));
            assertThat(blocked.get("balanceAfter")).isEqualTo(blocked.get("balanceBefore"));
        }

        JsonNode cancelled = same(
                effect(Map.of("action", "CANCEL_REFUND", "refundId", id(refund)), OWNER_A),
                () -> school.cancelRefund(refund, OWNER_A));
        assertThat(cancelled.get("cancellation").get("samePerson").asBoolean()).isFalse();
        assertThat(cancelled.get("canCancel").asBoolean()).isFalse();
        assertBalance("0.000", "0.000", "6430.000", "600.000", "100.000");
        assertProblem(school.cancelRefund(cancelled, OWNER_A), HttpStatus.CONFLICT, "refund.cancelled");
        assertThat(effect(Map.of("action", "CANCEL_REFUND", "refundId", id(refund)), OWNER_A)
                        .get("blockedBy")
                        .asString())
                .isEqualTo("refund.cancelled");
        assertThat(history(school.payment(first)))
                .containsExactlyInAnyOrder("REFUND_CANCELLED", "REFUNDED", "CHEQUE_CLEARED", "RECORDED");
        assertThat(school.payment(first).get("refunds")).hasSize(1);
        ok(school.cancel(second, OWNER_A));
        ok(school.status(first, 0, "put-back", null, OWNER_A));
        assertSums();
    }

    // AC-35: the student moved to another family: cancelling makes the new family owe the amount
    @Test
    void cancel_studentMovedToAnotherFamily() {
        JsonNode payment = school.paid(List.of(cash("6430.000")));
        UUID other = school.family();
        school.update("UPDATE student SET family_id = ? WHERE id = ?", other, school.child1);

        JsonNode effect = effect(Map.of("action", "CANCEL_PAYMENT", "paymentId", id(payment)), OWNER_A);
        assertThat(sum(effect.get("dueAgain"))).isEqualByComparingTo("6430.000");
        same(effect, () -> school.cancel(payment, OWNER_A));

        assertBalance("0.000", "0.000", "3480.000", "0.000", "0.000");
        assertThat(school.get(account(ESTABLISHMENT_A1, other), OWNER_A)
                        .get("balance")
                        .get("left")
                        .asString())
                .isEqualTo("2950.000");
    }

    // ------------------------------------------------------------------------------------- everything together

    // Preview = action, the two sums, and the balance made from the rows, after each step of a long story
    @Test
    void randomStory_previewEqualsAction_sumsHold() {
        Random random = new Random(105);
        List<JsonNode> recorded = new ArrayList<>();
        List<JsonNode> refunds = new ArrayList<>();
        Map<String, Integer> done = new HashMap<>();
        Set<UUID> archived = new HashSet<>();
        for (int step = 0; step < 140; step++) {
            String action = List.of(
                            "RECORD",
                            "RECORD",
                            "USE_CREDIT",
                            "UNDO_CREDIT_USE",
                            "CLEAR_MEANS",
                            "REJECT_MEANS",
                            "RETURN_MEANS",
                            "PUT_BACK_MEANS",
                            "PUT_BACK_MEANS",
                            "CANCEL_PAYMENT",
                            "REFUND",
                            "CANCEL_REFUND",
                            "ARCHIVE",
                            "CHANGE_LEVEL",
                            "CHANGE_LEVEL",
                            "CORRECT",
                            "CORRECT",
                            "RELEASE_REVIEW")
                    .get(random.nextInt(18));
            String amount = BigDecimal.valueOf(1 + random.nextInt(900_000), 3).toPlainString();
            Map<String, Object> request = new HashMap<>(Map.of("action", action));
            Supplier<MvcTestResult> call;
            if (action.equals("RECORD") || recorded.isEmpty()) {
                List<Map<String, Object>> means = List.of(
                        cash(amount), cheque("150.000", "R" + step, "2026-10-05"), bill("90.500", "2026-11-05"));
                Map<String, Object> body =
                        random.nextBoolean() ? school.request(means) : school.request(school.family, means, List.of());
                recorded.add(ok(school.record(body, OWNER_A)));
                assertSumsNow();
                continue;
            }
            if (List.of("ARCHIVE", "CHANGE_LEVEL", "CORRECT").contains(action)) {
                UUID student = random.nextBoolean() ? school.child1 : school.child2;
                String choice = List.of("KEEP", "RELEASE", "LATER").get(random.nextInt(3));
                if (feesChange(action, student, choice, amount, random, archived)) {
                    done.merge(action, 1, Integer::sum);
                }
                assertSumsNow();
                continue;
            }
            JsonNode payment = recorded.get(random.nextInt(recorded.size()));
            int means = 1 + random.nextInt(2);
            switch (action) {
                case "CLEAR_MEANS", "REJECT_MEANS", "RETURN_MEANS", "PUT_BACK_MEANS" -> {
                    request.put("paymentMeansId", id(payment.get("means").get(means)));
                    String path = action.replace("_MEANS", "").replace('_', '-').toLowerCase(java.util.Locale.ROOT);
                    call = () -> school.status(payment, means, path, DAY, OWNER_A);
                }
                case "CANCEL_PAYMENT" -> {
                    request.put("paymentId", id(payment));
                    call = () -> school.cancel(payment, OWNER_A);
                }
                case "RELEASE_REVIEW" -> {
                    List<JsonNode> open = elements(
                                    school.get("/api/v1/fee-reviews", OWNER_A).get("content"))
                            .stream()
                            .filter(item -> item.get("type").asString().contains("_AFTER_"))
                            .toList();
                    if (open.isEmpty()) {
                        continue;
                    }
                    JsonNode review = open.get(random.nextInt(open.size()));
                    request.put("feeReviewId", id(review));
                    call = () -> school.api.put(
                            ApiCalls.establishment(ESTABLISHMENT_A1) + "/fee-reviews/" + id(review) + "/decision",
                            Map.of("version", review.get("version").asLong(), "decision", "END"),
                            OWNER_A,
                            ORG_A);
                }
                case "USE_CREDIT" -> {
                    request.put("familyId", school.family);
                    request.put("amount", amount);
                    call = null;
                }
                case "UNDO_CREDIT_USE" -> {
                    String use = lastUse();
                    if (use == null) {
                        continue;
                    }
                    request.put("creditUseId", use);
                    call = () -> school.undoUse(use, OWNER_A);
                }
                case "REFUND" -> {
                    request.put("familyId", school.family);
                    request.put("amount", amount);
                    call = () -> school.refund(school.refundRequest(amount, "CASH"), OWNER_A);
                }
                default -> {
                    if (refunds.isEmpty()) {
                        continue;
                    }
                    JsonNode refund = refunds.removeLast();
                    request.put("refundId", id(refund));
                    call = () -> school.cancelRefund(refund, OWNER_A);
                }
            }
            JsonNode effect = effect(request, OWNER_A);
            if (action.equals("USE_CREDIT")) {
                if (effect.get("blockedBy").isNull() && effect.get("pays").isEmpty()) {
                    continue;
                }
                List<Map<String, Object>> sharing = elements(effect.get("pays")).stream()
                        .map(item ->
                                line(item.get("installment"), item.get("amount").asString()))
                        .toList();
                call = () -> school.useCredit(UUID.randomUUID(), sharing, OWNER_A);
            }
            if (!effect.get("blockedBy").isNull()) {
                if (!action.equals("USE_CREDIT")) {
                    assertProblem(
                            call.get(),
                            HttpStatus.CONFLICT,
                            effect.get("blockedBy").asString());
                }
            } else {
                JsonNode answer = same(effect, call);
                done.merge(action, 1, Integer::sum);
                if (action.equals("REFUND")) {
                    refunds.add(answer);
                }
            }
            assertSumsNow();
        }
        assertThat(done).hasSizeGreaterThanOrEqualTo(12).containsKeys("ARCHIVE", "CHANGE_LEVEL", "CORRECT");
    }

    /** A step of the story that changes the fees of a student; an archived one comes back instead. False = nothing. */
    private boolean feesChange(
            String action, UUID student, String choice, String amount, Random random, Set<UUID> archived) {
        String uri = StudentCalls.student(student);
        long version = school.get(uri, OWNER_A).get("version").asLong();
        if (!action.equals("CORRECT") && archived.remove(student)) {
            ok(school.api.post(uri + "/restore", Map.of("version", version), OWNER_A, ORG_A));
            return false;
        }
        String fees = ApiCalls.year(ESTABLISHMENT_A1, school.year) + "/student-fees/" + student;
        Map<String, Object> request = new HashMap<>(Map.of("action", action, "paidInstallmentsChoice", choice));
        Supplier<MvcTestResult> call;
        switch (action) {
            case "ARCHIVE" -> {
                request.put("date", DAY);
                archived.add(student);
                call = () -> school.api.post(
                        uri + "/archive",
                        Map.of(
                                "version",
                                version,
                                "archivedOn",
                                DAY,
                                "reason",
                                "LEFT",
                                "paidInstallmentsChoice",
                                choice),
                        OWNER_A,
                        ORG_A);
            }
            case "CHANGE_LEVEL" -> {
                JsonNode enrollment = school.get(EnrollmentTestData.enrollments(student), OWNER_A)
                        .get("content")
                        .get(0);
                boolean first = school.count(
                                "SELECT count(*) FROM enrollment_placement WHERE enrollment_id = ?::uuid"
                                        + " AND to_date IS NULL AND offered_level_id = ?",
                                id(enrollment),
                                school.level)
                        == 1;
                UUID level = first ? school.level2 : school.level;
                request.put("offeredLevelId", level);
                call = () -> school.api.post(
                        EnrollmentTestData.placements(student, UUID.fromString(id(enrollment))),
                        Map.of(
                                "version",
                                enrollment.get("version").asLong(),
                                "offeredLevelId",
                                level,
                                "paidInstallmentsChoice",
                                choice),
                        OWNER_A,
                        ORG_A);
            }
            default -> {
                List<JsonNode> rows = elements(school.get(fees, OWNER_A).get("installments"));
                JsonNode row = rows.get(random.nextInt(rows.size()));
                request.put("installmentId", id(row));
                request.put("amount", amount);
                call = () -> school.api.post(
                        ApiCalls.establishment(ESTABLISHMENT_A1) + "/installments/" + id(row) + "/corrections",
                        Map.of("version", row.get("version").asLong(), "amount", amount, "reason", "Test"),
                        OWNER_A,
                        ORG_A);
            }
        }
        same(ok(school.api.post(fees + "/effects", request, OWNER_A, ORG_A)), call);
        return true;
    }

    // ------------------------------------------------------------------------------------- access

    // AC-57 and the table "Roles": the preview has the roles of its action
    @Test
    void roles_byAction() {
        JsonNode payment = school.paid(List.of(cash("7000.000"), cheque("10.000", "11", "2026-10-05")));
        Map<String, Object> clear = meansEffect("CLEAR_MEANS", payment, 1);
        Map<String, Object> giveBack = meansEffect("RETURN_MEANS", payment, 1);
        Map<String, Object> cancel = Map.of("action", "CANCEL_PAYMENT", "paymentId", id(payment));
        Map<String, Object> refund = Map.of("action", "REFUND", "familyId", school.family, "amount", "1.000");
        Map<String, Object> use = Map.of("action", "USE_CREDIT", "familyId", school.family, "amount", "1.000");

        assertThat(statuses(SECRETARY_A1, use, clear, giveBack, cancel, refund))
                .containsExactly(200, 403, 403, 403, 403);
        assertThat(statuses(ACCOUNTANT_A1, use, clear, giveBack, cancel, refund))
                .containsExactly(200, 200, 403, 403, 403);
        assertThat(statuses(DIRECTOR_A1, use, clear, giveBack, cancel, refund)).containsOnly(200);
        assertThat(statuses(TEACHER_A, use, clear, giveBack, cancel, refund)).containsOnly(403);
        assertProblem(school.status(payment, 1, "clear", DAY, SECRETARY_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(school.status(payment, 1, "return", DAY, ACCOUNTANT_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                school.status(payment, 1, "put-back", null, ACCOUNTANT_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        JsonNode bySecretary = school.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), SECRETARY_A1);
        assertThat(actions(bySecretary)).isEmpty();
        assertThat(actions(bySecretary.get("means").get(1))).isEmpty();
        assertThat(actions(school.get(payments(ESTABLISHMENT_A1) + "/" + id(payment), ACCOUNTANT_A1)
                        .get("means")
                        .get(1)))
                .containsExactly("CLEAR", "REJECT", "DEPOSIT");
        // fields each action needs
        assertThat(StudentCalls.errors(school.effect(Map.of("action", "REFUND", "familyId", school.family), OWNER_A)))
                .containsExactly("amount:validation.required");
        assertThat(StudentCalls.errors(school.effect(Map.of("action", "CLEAR_MEANS"), OWNER_A)))
                .containsExactly("paymentMeansId:validation.required");
        assertProblem(
                school.effect(Map.of("action", "RELEASE_REVIEW", "feeReviewId", UUID.randomUUID()), OWNER_A),
                HttpStatus.NOT_FOUND,
                "feeReview.notFound");
    }

    // AC-2, AC-57, AC-58: a former school acts on its money; another school and another organization find nothing
    @Test
    void scope_formerSchool_otherSchool_otherOrganization() {
        JsonNode payment = school.paid(List.of(cash("7000.000"), cheque("10.000", "12", "2026-10-05")));
        JsonNode refund = ok(school.refund(school.refundRequest("5.000", "CASH"), OWNER_A));
        long lines = school.count("SELECT count(*) FROM payment_allocation");
        for (Object[] who : List.of(
                new Object[] {ESTABLISHMENT_A2, OWNER_A, ORG_A}, new Object[] {ESTABLISHMENT_B1, OWNER_B, ORG_B})) {
            String base = ApiCalls.establishment((UUID) who[0]);
            TestUser user = (TestUser) who[1];
            UUID tenant = (UUID) who[2];
            String means = base + "/payments/" + id(payment) + "/means/"
                    + id(payment.get("means").get(1));
            Map<String, Object> reason = Map.of("version", 0, "reason", "x");
            assertProblem(
                    school.api.post(base + "/payments/" + id(payment) + "/cancel", reason, user, tenant),
                    HttpStatus.NOT_FOUND,
                    "payment.notFound");
            assertProblem(
                    school.api.post(means + "/clear", Map.of("version", 0, "date", DAY), user, tenant),
                    HttpStatus.NOT_FOUND,
                    "payment.notFound");
            assertProblem(
                    school.api.post(
                            means + "/reject", Map.of("version", 0, "date", DAY, "reason", "OTHER"), user, tenant),
                    HttpStatus.NOT_FOUND,
                    "payment.notFound");
            assertProblem(
                    school.api.post(means + "/return", Map.of("version", 0, "date", DAY, "reason", "x"), user, tenant),
                    HttpStatus.NOT_FOUND,
                    "payment.notFound");
            assertProblem(
                    school.api.post(means + "/put-back", Map.of("version", 0), user, tenant),
                    HttpStatus.NOT_FOUND,
                    "payment.notFound");
            assertProblem(
                    school.api.post(base + "/refunds/" + id(refund) + "/cancel", reason, user, tenant),
                    HttpStatus.NOT_FOUND,
                    "refund.notFound");
            assertProblem(
                    school.api.post(base + "/credit-uses/" + UUID.randomUUID() + "/undo", null, user, tenant),
                    HttpStatus.NOT_FOUND,
                    "creditUse.notFound");
            assertProblem(
                    school.api.post(
                            base + "/family-accounts/" + school.family + "/refunds",
                            school.refundRequest("1.000", "CASH"),
                            user,
                            tenant),
                    HttpStatus.NOT_FOUND,
                    "family.notFound");
            for (Map<String, Object> request : List.of(
                    meansEffect("CLEAR_MEANS", payment, 1),
                    Map.<String, Object>of("action", "CANCEL_PAYMENT", "paymentId", id(payment)),
                    Map.<String, Object>of("action", "CANCEL_REFUND", "refundId", id(refund)),
                    Map.<String, Object>of("action", "REFUND", "familyId", school.family, "amount", "1.000"))) {
                assertThat(school.api.post(base + "/payment-effects", request, user, tenant))
                        .as(request.toString())
                        .hasStatus(HttpStatus.NOT_FOUND);
            }
            assertThat(Json.body(school.api.get(base + "/payment-reversals", user, tenant))
                            .get("content"))
                    .isEmpty();
            assertThat(Json.body(school.api.get(base + "/cash-desk?day=" + DAY, user, tenant))
                            .get("payments"))
                    .isEmpty();
        }
        assertThat(school.count("SELECT count(*) FROM payment_allocation")).isEqualTo(lines);

        // the family left for A2: A1 still manages the money it received
        school.update(
                "UPDATE student SET establishment_id = ? WHERE id IN (?, ?)",
                ESTABLISHMENT_A2,
                school.child1,
                school.child2);
        ok(school.status(payment, 1, "reject", DAY, DIRECTOR_A1));
        ok(school.cancelRefund(refund, DIRECTOR_A1));
        JsonNode cancelled = ok(school.cancel(payment, DIRECTOR_A1));
        assertThat(cancelled.get("family").get("visible").asBoolean()).isFalse();
        assertThat(cancelled.toString()).doesNotContain("+216");
    }

    // ------------------------------------------------------------------------------------- audit and logs

    // AC-59: one event per action, context = the family; no name, amount, number or reason
    @Test
    void auditAndLogs_noPersonalData(CapturedOutput output) {
        JsonNode payment = school.paid(List.of(cash("7000.123"), cheque("10.456", "N987654", "2026-10-05")));
        ok(school.status(payment, 1, "clear", DAY, OWNER_A));
        ok(school.status(payment, 1, "put-back", null, OWNER_A));
        ok(school.status(payment, 1, "return", DAY, OWNER_A));
        ok(school.status(payment, 1, "put-back", null, OWNER_A));
        ok(school.status(payment, 1, "reject", DAY, OWNER_A));
        JsonNode refund = ok(school.refund(school.refundRequest("50.123", "CASH"), OWNER_A));
        school.cancel(payment, OWNER_A);
        ok(school.cancelRefund(refund, OWNER_A));
        UUID child = school.child(school.family, "00999", "Meriem", "مريم");
        school.enroll(child, school.year, school.level);
        String use = useCredit("20.000");
        assertThat(school.undoUse(use, OWNER_A)).hasStatus(HttpStatus.NO_CONTENT);
        ok(school.cancel(payment, OWNER_A));

        for (String action : List.of(
                "cheque.cleared",
                "cheque.putBack",
                "cheque.returned",
                "cheque.rejected",
                "refund.recorded",
                "refund.cancelled",
                "credit.used",
                "credit.useUndone",
                "payment.cancelled")) {
            assertThat(fixture.auditRows(action))
                    .as(action)
                    .isNotEmpty()
                    .allSatisfy(row -> assertThat(row)
                            .containsEntry("context_type", "FAMILY")
                            .containsEntry("context_id", school.family))
                    .anySatisfy(row -> assertThat(row).containsEntry("outcome", "ok"));
        }
        assertThat(fixture.auditRows("payment.cancelled"))
                .anySatisfy(row -> assertThat(row).containsEntry("error_code", "payment.refunded"));
        String rows = fixture.auditRows().toString();
        for (String value : List.of(
                "7000.123", "10.456", "50.123", "987654", "secret", "BIAT", "Meriem", "مريم", "Ben Salah", "Testeur")) {
            assertThat(rows).doesNotContain(value);
            assertThat(output.getAll()).doesNotContain(value);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private static String id(JsonNode node) {
        return node.get("id").asString();
    }

    private static Map<String, Object> meansEffect(String action, JsonNode payment, int index) {
        return Map.of(
                "action", action, "paymentMeansId", id(payment.get("means").get(index)));
    }

    private JsonNode effect(Map<String, Object> request, TestUser user) {
        return ok(school.effect(request, user));
    }

    /** Does the action; the balance of the family is then exactly what the effect said. */
    private JsonNode same(JsonNode effect, Supplier<MvcTestResult> action) {
        assertThat(effect.get("blockedBy").isNull()).as(effect.toString()).isTrue();
        assertThat(school.account(OWNER_A).get("balance")).isEqualTo(effect.get("balanceBefore"));
        MvcTestResult result = action.get();
        assertThat(result.getResponse().getStatus()).isBetween(200, 204);
        assertThat(school.account(OWNER_A).get("balance")).isEqualTo(effect.get("balanceAfter"));
        return result.getResponse().getStatus() == 204 ? effect : ok(result);
    }

    /** Uses credit with the proposal; the id of the use. */
    private String useCredit(String amount) {
        JsonNode effect = effect(Map.of("action", "USE_CREDIT", "familyId", school.family, "amount", amount), OWNER_A);
        ok(school.useCredit(
                UUID.randomUUID(),
                elements(effect.get("pays")).stream()
                        .map(item ->
                                line(item.get("installment"), item.get("amount").asString()))
                        .toList(),
                OWNER_A));
        return lastUse();
    }

    private @Nullable String lastUse() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id::text FROM credit_use ORDER BY created_at DESC, id DESC LIMIT 1")
                .query(String.class)
                .optional()
                .orElse(null));
    }

    private void assertBalance(String paid, String covered, String left, String credit, String refundable) {
        JsonNode balance = school.account(OWNER_A).get("balance");
        assertThat(List.of("paid", "covered", "left", "credit", "refundableCredit").stream()
                        .map(field -> balance.get(field).asString()))
                .containsExactly(paid, covered, left, credit, refundable);
    }

    private static BigDecimal sum(JsonNode lines) {
        return elements(lines).stream()
                .map(item -> new BigDecimal(item.get("amount").asString()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static List<String> actions(JsonNode node) {
        return elements(node.get("allowedActions")).stream()
                .map(JsonNode::asString)
                .toList();
    }

    private List<String> allowed(TestUser user) {
        return actions(school.account(user));
    }

    private static List<String> history(JsonNode payment) {
        return elements(payment.get("history")).stream()
                .map(item -> item.get("type").asString())
                .toList();
    }

    @SafeVarargs
    private List<Integer> statuses(TestUser user, Map<String, Object>... requests) {
        return List.of(requests).stream()
                .map(request -> school.effect(request, user).getResponse().getStatus())
                .toList();
    }

    /** "Always true" 2, from the rows, without the service. */
    private void assertSums() {
        assertSums(new BigDecimal("6430.000"));
    }

    /** The same when the fees changed too: what the installments cost now. */
    private void assertSumsNow() {
        assertSums(school.amount("SELECT sum(amount) FROM installment WHERE status = 'ACTIVE'"));
    }

    private void assertSums(BigDecimal cost) {
        for (String sql : List.of(
                "SELECT count(*) FROM installment i WHERE (SELECT COALESCE(sum(a.amount), 0) FROM payment_allocation a"
                        + " WHERE a.installment_id = i.id AND a.released_at IS NULL)"
                        + " > CASE WHEN i.status = 'ACTIVE' THEN i.amount ELSE 0 END",
                "SELECT count(*) FROM payment_means m JOIN payment p ON p.id = m.payment_id WHERE"
                        + " (SELECT COALESCE(sum(a.amount), 0) FROM payment_allocation a WHERE a.payment_means_id = m.id"
                        + " AND a.released_at IS NULL) + (SELECT COALESCE(sum(l.amount), 0) FROM refund_line l"
                        + " JOIN refund r ON r.id = l.refund_id WHERE l.payment_means_id = m.id AND r.cancelled_at IS NULL)"
                        + " > CASE WHEN p.cancelled_at IS NOT NULL OR m.status IN ('REJECTED', 'RETURNED') THEN 0"
                        + " ELSE m.amount END")) {
            assertThat(school.count(sql)).isZero();
        }
        // paid + covered + left = what the installments cost
        JsonNode balance = school.account(OWNER_A).get("balance");
        assertThat(new BigDecimal(balance.get("paid").asString())
                        .add(new BigDecimal(balance.get("covered").asString()))
                        .add(new BigDecimal(balance.get("left").asString())))
                .isEqualByComparingTo(cost);
    }
}
