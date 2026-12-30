package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.DAY;
import static com.myschool.testsupport.PaymentSchool.bill;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.exampleMeans;
import static com.myschool.testsupport.PaymentSchool.means;
import static com.myschool.testsupport.PaymentSchool.ok;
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
import com.myschool.testsupport.Json;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.function.Supplier;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-106 part A: cheques and traites by date, taken to the bank, cleared several at once (AC-17 to AC-28, AC-38 to AC-40). */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class ChequeIT {

    /** The day of the example of the spec. */
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    // ------------------------------------------------------------------------------------- list

    // The example on 23 December: cheque B waits since 05/11, cheque A was rejected and the family owes 1 098.000
    // (AC-17, AC-18)
    @Test
    void list_example_dueDateAndRejected() {
        JsonNode payment = school.paid(exampleMeans());
        clock.set(LocalDate.of(2026, 10, 8));
        ok(school.status(payment, 1, "reject", LocalDate.of(2026, 10, 8), OWNER_A));
        clock.set(TODAY);

        JsonNode page = list("TO_DEPOSIT", "", SECRETARY_A1);
        assertThat(counts(page)).containsExactly("TO_DEPOSIT 1", "UPCOMING 0", "DEPOSITED 0", "REJECTED 1");
        JsonNode b = page.get("content").get(0);
        assertThat(b.get("number").asString()).isEqualTo("1204582");
        assertThat(b.get("amount").asString()).isEqualTo("700.000");
        assertThat(b.get("date").asString()).isEqualTo("2026-11-05");
        assertThat(b.get("bank").asString()).isEqualTo("BIAT");
        assertThat(b.get("receipt")).isEqualTo(receipt(payment));
        assertThat(b.get("paymentId").asString()).isEqualTo(id(payment));
        assertThat(b.get("family").get("id").asString()).isEqualTo(school.family.toString());
        assertThat(b.get("familyLate").isNull()).isTrue();

        JsonNode a = list("REJECTED", "", SECRETARY_A1).get("content").get(0);
        assertThat(a.get("rejectionReason").asString()).isEqualTo("NOT_ENOUGH_MONEY");
        assertThat(a.get("statusDate").asString()).isEqualTo("2026-10-08");
        assertThat(a.get("familyLate").asString()).isEqualTo("1098.000");
    }

    // AC-17: the four groups, their order, and the day that changes at midnight in Tunis
    @Test
    void list_groups_orderAndToday() {
        school.paid(List.of(
                cheque("10.000", "3", "2026-10-03"),
                cheque("10.000", "1", "2026-10-01"),
                bill("10.000", "2026-10-02"),
                cheque("10.000", "5", "2026-12-01"),
                cheque("10.000", "4", "2026-11-01")));
        clock.set(LocalDate.of(2026, 10, 2));

        assertThat(dates("TO_DEPOSIT")).containsExactly("2026-10-01", "2026-10-02");
        assertThat(dates("UPCOMING")).containsExactly("2026-10-03", "2026-11-01", "2026-12-01");
        // 23:30 in Tunis is still the 2nd; 23:30 UTC is already the 3rd there
        clock.set(java.time.Instant.parse("2026-10-02T22:30:00Z"));
        assertThat(dates("TO_DEPOSIT")).hasSize(2);
        clock.set(java.time.Instant.parse("2026-10-02T23:30:00Z"));
        assertThat(dates("TO_DEPOSIT")).containsExactly("2026-10-01", "2026-10-02", "2026-10-03");

        clock.set(LocalDate.of(2026, 10, 4));
        List<JsonNode> due = elements(list("TO_DEPOSIT", "", OWNER_A).get("content"));
        ok(deposit(LocalDate.of(2026, 10, 4), OWNER_A, due.get(0)));
        ok(deposit(LocalDate.of(2026, 10, 3), OWNER_A, reload(due.get(2))));
        assertThat(elements(list("DEPOSITED", "", OWNER_A).get("content")).stream()
                        .map(item -> item.get("depositedOn").asString()))
                .containsExactly("2026-10-03", "2026-10-04");
        assertThat(counts(list("DEPOSITED", "", OWNER_A)))
                .containsExactly("TO_DEPOSIT 1", "UPCOMING 2", "DEPOSITED 2", "REJECTED 0");
        // one per page
        JsonNode second = list("UPCOMING", "&page=1&size=1", OWNER_A);
        assertThat(second.get("content").get(0).get("date").asString()).isEqualTo("2026-12-01");
        assertThat(second.get("page").get("totalElements").asInt()).isEqualTo(2);
    }

    // AC-19: cancelled, cleared and returned: in no group
    @Test
    void list_cancelledClearedReturned_inNoGroup() {
        JsonNode cancelled = school.paid(List.of(cheque("10.000", "1", "2026-09-20")));
        ok(school.cancel(cancelled, OWNER_A));
        JsonNode other = school.paid(List.of(cheque("20.000", "2", "2026-09-20"), cheque("30.000", "3", "2026-09-20")));
        assertThat(numbers("TO_DEPOSIT", "")).containsExactly("2", "3");
        ok(school.status(other, 0, "clear", DAY, OWNER_A));
        ok(school.status(other, 1, "return", DAY, OWNER_A));

        assertThat(counts(list("TO_DEPOSIT", "", OWNER_A)))
                .containsExactly("TO_DEPOSIT 0", "UPCOMING 0", "DEPOSITED 0", "REJECTED 0");
        assertThat(list("TO_DEPOSIT", "", OWNER_A).get("banks")).isEmpty();
    }

    // AC-20: the filters work together, and the numbers of the groups follow them
    @Test
    void list_filters() {
        UUID other = school.family();
        school.child(other, "00300", "Omar", "عمر");
        school.paid(List.of(
                cheque("10.000", "AB-771", "2026-09-10"),
                means("CHEQUE", "11.000", "STB", "882", "2026-09-12"),
                bill("12.000", "2026-09-14"),
                cheque("13.000", "991", "2026-10-30")));
        school.paid(other, List.of(cheque("14.000", "993", "2026-09-15")));

        assertThat(amounts("&method=BILL_OF_EXCHANGE")).containsExactly("12.000");
        assertThat(amounts("&method=CHEQUE")).containsExactly("10.000", "11.000", "14.000");
        assertThat(amounts("&bank=STB")).containsExactly("11.000");
        assertThat(amounts("&from=2026-09-12&to=2026-09-14")).containsExactly("11.000", "12.000");
        assertThat(amounts("&q=ab-77")).containsExactly("10.000");
        assertThat(amounts("&q=omar")).containsExactly("14.000");
        assertThat(amounts("&q=00131")).containsExactly("10.000", "11.000", "12.000");
        assertThat(amounts("&q=عمر&bank=STB")).isEmpty();
        // the receipt number is not a cheque number
        assertThat(amounts("&q=00002")).isEmpty();
        JsonNode page = list("TO_DEPOSIT", "&q=99", OWNER_A);
        assertThat(counts(page)).containsExactly("TO_DEPOSIT 1", "UPCOMING 1", "DEPOSITED 0", "REJECTED 0");
        assertThat(elements(page.get("banks")).stream().map(JsonNode::asString)).containsExactly("BIAT", "STB");
    }

    // ------------------------------------------------------------------------------------- deposit

    // AC-21, AC-23, AC-28, AC-40: several at once; no amount moves; one version step for a payment; history and audit
    @Test
    void deposit_andUndo_noAmountMoves() {
        JsonNode payment = school.paid(exampleMeans());
        JsonNode bill = school.paid(List.of(bill("50.000", "2026-12-01")));
        JsonNode before = school.account(OWNER_A).get("balance");

        assertThat(ok(deposit(DAY, ACCOUNTANT_A1, ref(payment, 1), ref(payment, 2), ref(bill, 0)))
                        .get("changed")
                        .asInt())
                .isEqualTo(3);

        assertThat(school.account(OWNER_A).get("balance")).isEqualTo(before);
        JsonNode seen = school.payment(payment);
        assertThat(seen.get("version").asLong())
                .isEqualTo(payment.get("version").asLong() + 1);
        assertThat(seen.get("status").asString()).isEqualTo("TO_CASH");
        JsonNode means = seen.get("means").get(1);
        assertThat(means.get("status").asString()).isEqualTo("RECEIVED");
        assertThat(means.get("depositedOn").asString()).isEqualTo("2026-09-20");
        assertThat(actions(means)).containsExactly("CLEAR", "REJECT", "UNDO_DEPOSIT", "RETURN");
        JsonNode event = seen.get("history").get(0);
        assertThat(event.get("type").asString()).isEqualTo("CHEQUE_DEPOSITED");
        assertThat(event.get("date").asString()).isEqualTo("2026-09-20");
        assertThat(event.get("by").get("userId").asString())
                .isEqualTo(ACCOUNTANT_A1.id().toString());
        assertThat(counts(list("DEPOSITED", "", OWNER_A)))
                .containsExactly("TO_DEPOSIT 0", "UPCOMING 0", "DEPOSITED 3", "REJECTED 0");

        clock.set(DAY.plusDays(1));
        ok(undo(DIRECTOR_A1, ref(seen, 1)));
        JsonNode undone = school.payment(payment);
        assertThat(undone.get("means").get(1).get("depositedOn").isNull()).isTrue();
        assertThat(undone.get("history").get(0).get("type").asString()).isEqualTo("CHEQUE_DEPOSIT_REMOVED");
        assertThat(undone.get("history").get(0).get("date").isNull()).isTrue();
        assertThat(school.account(OWNER_A).get("balance")).isEqualTo(before);
        assertThat(numbers("UPCOMING", "")).containsExactly("1204581");

        assertThat(fixture.auditRows("cheque.deposited"))
                .hasSize(3)
                .allSatisfy(row -> assertThat(row)
                        .containsEntry("target_type", "PAYMENT_MEANS")
                        .containsEntry("context_type", "FAMILY")
                        .containsEntry("context_id", school.family)
                        .containsEntry("outcome", "ok"));
        assertThat(fixture.auditRows("cheque.depositRemoved")).hasSize(1);
        // reading writes nothing
        int events = fixture.auditRows().size();
        list("DEPOSITED", "", OWNER_A);
        assertThat(fixture.auditRows()).hasSize(events);
    }

    // AC-21, AC-24: the dates
    @Test
    void dates_futureBeforePaymentBeforeDeposit_refused() {
        JsonNode payment =
                school.paid(List.of(cheque("10.000", "1", "2026-10-05"), cheque("20.000", "2", "2026-10-05")));
        clock.set(DAY.plusDays(10));
        for (LocalDate wrong : List.of(DAY.plusDays(11), DAY.minusDays(1))) {
            assertThat(StudentCalls.errors(deposit(wrong, OWNER_A, ref(payment, 0))))
                    .containsExactly("date:validation.invalid");
            assertThat(StudentCalls.errors(clear(wrong, OWNER_A, ref(payment, 0))))
                    .containsExactly("date:validation.invalid");
        }
        // a cheque before its own date is not refused (AC-22)
        ok(deposit(DAY.plusDays(5), OWNER_A, ref(payment, 0)));
        JsonNode seen = school.payment(payment);
        assertThat(StudentCalls.errors(clear(DAY.plusDays(4), OWNER_A, ref(seen, 0), ref(seen, 1))))
                .containsExactly("date:validation.invalid");
        for (String action : List.of("clear", "reject")) {
            assertThat(StudentCalls.errors(school.status(payment, 0, action, DAY.plusDays(4), OWNER_A)))
                    .as(action)
                    .containsExactly("date:validation.invalid");
        }
        assertThat(numbers("DEPOSITED", "")).containsExactly("1");
        ok(school.status(payment, 0, "clear", DAY.plusDays(5), OWNER_A));
        assertThat(school.payment(payment)
                        .get("means")
                        .get(0)
                        .get("depositedOn")
                        .asString())
                .isEqualTo("2026-09-25");
    }

    // AC-27: not returned while at the bank; put back keeps the deposit
    @Test
    void depositedCheque_notReturned_putBackKeepsTheDate() {
        JsonNode payment = school.paid(List.of(cheque("10.000", "1", "2026-10-05")));
        ok(deposit(DAY, OWNER_A, ref(payment, 0)));

        assertProblem(school.status(payment, 0, "return", DAY, OWNER_A), HttpStatus.CONFLICT, "cheque.deposited");
        Map<String, Object> effect = Map.of(
                "action",
                "RETURN_MEANS",
                "paymentMeansId",
                id(payment.get("means").get(0)));
        assertThat(ok(school.effect(effect, OWNER_A)).get("blockedBy").asString())
                .isEqualTo("cheque.deposited");

        ok(school.status(payment, 0, "reject", DAY, OWNER_A));
        assertThat(ok(school.effect(effect, OWNER_A)).get("blockedBy").asString())
                .isEqualTo("cheque.invalidStatus");
        assertThat(numbers("REJECTED", "")).containsExactly("1");
        ok(school.status(payment, 0, "put-back", null, OWNER_A));
        assertThat(numbers("DEPOSITED", "")).containsExactly("1");
        ok(undo(OWNER_A, ref(school.payment(payment), 0)));
        ok(school.status(payment, 0, "return", DAY, OWNER_A));
    }

    // ------------------------------------------------------------------------------------- clear

    // AC-24: deposited or not, of two families; the same balances as one by one
    @Test
    void clear_several_paidInsteadOfCovered() {
        UUID other = school.family();
        UUID child = school.child(other, "00300", "Omar", "عمر");
        school.enroll(child, school.year, school.level);
        JsonNode one = school.paid(exampleMeans());
        JsonNode two = school.paid(other, List.of(cheque("100.000", "9", "2026-09-21")));
        ok(deposit(DAY, OWNER_A, ref(one, 1)));

        ok(clear(DAY, ACCOUNTANT_A1, ref(two, 0), ref(school.payment(one), 1), ref(school.payment(one), 2)));

        JsonNode balance = school.account(OWNER_A).get("balance");
        assertThat(balance.get("paid").asString()).isEqualTo("2222.000");
        assertThat(balance.get("covered").asString()).isEqualTo("0.000");
        assertThat(balance.get("left").asString()).isEqualTo("4208.000");
        assertThat(school.payment(two).get("status").asString()).isEqualTo("CASHED");
        assertThat(fixture.auditRows("cheque.cleared"))
                .hasSize(3)
                .extracting(row -> row.get("context_id"))
                .containsExactlyInAnyOrder(school.family, school.family, other);
        // one put back alone afterwards: the history of each is its own
        ok(school.status(one, 1, "put-back", null, OWNER_A));
        assertThat(school.account(OWNER_A).get("balance").get("covered").asString())
                .isEqualTo("622.000");
    }

    // ------------------------------------------------------------------------------------- all or none

    // AC-25: one changed, one cancelled, one at the bank already: nothing is saved, and each is named
    @Test
    void batch_oneNotPossible_nothingSavedAndNamed() {
        JsonNode good = school.paid(List.of(cheque("10.000", "1", "2026-10-05")));
        JsonNode changed = school.paid(List.of(cheque("20.000", "2", "2026-10-05"), cash("1.000")));
        JsonNode cancelled = school.paid(List.of(cheque("30.000", "3", "2026-10-05")));
        ok(school.status(changed, 0, "reject", DAY, OWNER_A));
        ok(school.cancel(cancelled, OWNER_A));

        MvcTestResult result = deposit(DAY, OWNER_A, ref(good, 0), ref(changed, 0), ref(school.payment(cancelled), 0));
        assertProblem(result, HttpStatus.CONFLICT, "resource.conflict");
        assertThat(StudentCalls.errors(result))
                .containsExactly("cheques[1]:resource.conflict", "cheques[2]:payment.cancelled");
        assertThat(StudentCalls.errors(clear(DAY, OWNER_A, ref(good, 0), ref(school.payment(changed), 0))))
                .containsExactly("cheques[1]:cheque.invalidStatus");
        // cash is not a cheque
        assertThat(StudentCalls.errors(deposit(DAY, OWNER_A, ref(school.payment(changed), 1))))
                .containsExactly("cheques[0]:cheque.invalidStatus");
        assertThat(StudentCalls.errors(undo(OWNER_A, ref(good, 0)))).containsExactly("cheques[0]:cheque.invalidStatus");
        // the same twice, none, too many
        assertThat(StudentCalls.errors(deposit(DAY, OWNER_A, ref(good, 0), ref(good, 0))))
                .containsExactly("cheques[1].id:validation.invalid");
        assertThat(deposit(DAY, OWNER_A)).hasStatus(HttpStatus.BAD_REQUEST);
        Object[] many = Stream.generate(
                        () -> Map.<String, Object>of("id", UUID.randomUUID().toString(), "version", 0))
                .limit(101)
                .toArray();
        assertThat(deposit(DAY, OWNER_A, many)).hasStatus(HttpStatus.BAD_REQUEST);

        assertThat(school.count("SELECT count(*) FROM payment_means WHERE deposited_on IS NOT NULL"))
                .isZero();
        assertThat(school.count("SELECT count(*) FROM payment_means_deposit")).isZero();
        assertThat(school.payment(good).get("version")).isEqualTo(good.get("version"));
        assertThat(fixture.auditRows("cheque.deposited"))
                .isNotEmpty()
                .allSatisfy(row -> assertThat(row).containsEntry("outcome", "error"));
    }

    // AC-25: a double click, and two actions crossing each other in another order: one saves, no deadlock
    @RepeatedTest(2)
    void batch_atTheSameTime_onlyOneSaves() {
        List<JsonNode> payments = new ArrayList<>(List.of(school.paid(List.of(cheque("10.000", "1", "2026-10-05")))));
        for (int i = 2; i <= 6; i++) {
            UUID family = school.family();
            school.child(family, "0030" + i, "Omar", "عمر");
            payments.add(school.paid(family, List.of(cheque("10.000", String.valueOf(i), "2026-10-05"))));
        }
        Object[] refs = payments.stream().map(payment -> ref(payment, 0)).toArray();
        Object[] reversed =
                payments.reversed().stream().map(payment -> ref(payment, 0)).toArray();

        List<MvcTestResult> results = Stream.<Supplier<MvcTestResult>>of(
                        () -> deposit(DAY, OWNER_A, refs),
                        () -> deposit(DAY, OWNER_A, refs),
                        () -> clear(DAY, ACCOUNTANT_A1, reversed),
                        () -> school.status(payments.get(3), 0, "reject", DAY, DIRECTOR_A1))
                .map(CompletableFuture::supplyAsync)
                .toList()
                .stream()
                .map(CompletableFuture::join)
                .toList();

        assertThat(results)
                .allSatisfy(
                        result -> assertThat(result.getResponse().getStatus()).isIn(200, 409));
        assertThat(results.subList(0, 3).stream()
                        .filter(result -> result.getResponse().getStatus() == 200))
                .hasSizeLessThanOrEqualTo(1);
        // all or none
        assertThat(school.count("SELECT count(*) FROM payment_means_deposit")).isIn(0L, 6L);
        assertThat(school.count("SELECT count(*) FROM payment_means_status WHERE to_status = 'CLEARED'"))
                .isIn(0L, 6L);
    }

    // ------------------------------------------------------------------------------------- access

    // AC-38: another organization or establishment reads and changes nothing, one foreign id refuses everything
    @Test
    void otherOrganizationOrSchool_nothing() {
        JsonNode payment = school.paid(List.of(cheque("10.000", "77", "2026-09-10")));
        for (Object[] who : List.of(
                new Object[] {ESTABLISHMENT_A2, OWNER_A, ORG_A}, new Object[] {ESTABLISHMENT_B1, OWNER_B, ORG_B})) {
            String base = ApiCalls.establishment((UUID) who[0]);
            TestUser user = (TestUser) who[1];
            UUID tenant = (UUID) who[2];
            for (String query : List.of("", "&q=meriem", "&q=77", "&bank=BIAT")) {
                JsonNode page = Json.body(school.api.get(base + "/cheques?group=TO_DEPOSIT" + query, user, tenant));
                assertThat(page.get("content")).as(query).isEmpty();
                assertThat(page.get("banks")).as(query).isEmpty();
                assertThat(counts(page)).allSatisfy(count -> assertThat(count).endsWith(" 0"));
            }
            Map<String, Object> body = Map.of("cheques", List.of(ref(payment, 0)), "date", DAY);
            assertProblem(
                    school.api.post(base + "/cheque-deposits", body, user, tenant),
                    HttpStatus.NOT_FOUND,
                    "paymentMeans.notFound");
            assertProblem(
                    school.api.post(base + "/cheque-clearings", body, user, tenant),
                    HttpStatus.NOT_FOUND,
                    "paymentMeans.notFound");
            assertProblem(
                    school.api.post(
                            base + "/cheque-deposits/undo", Map.of("cheques", List.of(ref(payment, 0))), user, tenant),
                    HttpStatus.NOT_FOUND,
                    "paymentMeans.notFound");
        }
        assertProblem(
                deposit(
                        DAY,
                        OWNER_A,
                        ref(payment, 0),
                        Map.of("id", UUID.randomUUID().toString(), "version", 0)),
                HttpStatus.NOT_FOUND,
                "paymentMeans.notFound");
        assertProblem(
                school.api.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/cheques?group=TO_DEPOSIT", OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertThat(numbers("TO_DEPOSIT", "")).containsExactly("77");
    }

    // AC-37, roles: SECRETARY reads only; no total for the roles other than OWNER (AC-31)
    @Test
    void roles() {
        JsonNode payment = school.paid(List.of(cheque("10.000", "1", "2026-09-10")));
        assertThat(actions(list("TO_DEPOSIT", "", SECRETARY_A1).get("content").get(0)))
                .isEmpty();
        assertThat(actions(list("TO_DEPOSIT", "", ACCOUNTANT_A1).get("content").get(0)))
                .containsExactly("CLEAR", "REJECT", "DEPOSIT");
        assertThat(actions(list("TO_DEPOSIT", "", DIRECTOR_A1).get("content").get(0)))
                .containsExactly("CLEAR", "REJECT", "DEPOSIT", "RETURN");
        for (TestUser user : List.of(SECRETARY_A1, TEACHER_A)) {
            assertProblem(deposit(DAY, user, ref(payment, 0)), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertProblem(undo(user, ref(payment, 0)), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertProblem(clear(DAY, user, ref(payment, 0)), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
        assertProblem(
                school.api.get(
                        ApiCalls.establishment(ESTABLISHMENT_A1) + "/cheques?group=TO_DEPOSIT", TEACHER_A, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-8: a former school keeps its cheques, with names only
    @Test
    void formerFamily_namesOnly() {
        school.paid(List.of(cheque("10.000", "1", "2026-09-10")));
        school.update("UPDATE student SET establishment_id = ? WHERE family_id = ?", ESTABLISHMENT_A2, school.family);

        JsonNode page = list("TO_DEPOSIT", "", SECRETARY_A1);
        assertThat(page.get("content").get(0).get("family").get("visible").asBoolean())
                .isFalse();
        assertThat(page.toString()).doesNotContain("+216", "phone");
    }

    // AC-39: also when an action on several is refused
    @Test
    void auditAndLogs_noPersonalData(CapturedOutput output) {
        Map<String, Object> cheque = new LinkedHashMap<>(cheque("77.123", "N987654", "2026-10-05"));
        cheque.put("holderName", "Titulaire Secret");
        JsonNode payment = school.paid(List.of(cheque));
        list("UPCOMING", "&q=N98765", OWNER_A);
        list("UPCOMING", "&q=meriem", OWNER_A);
        deposit(DAY.plusDays(1), OWNER_A, ref(payment, 0));
        ok(deposit(DAY, OWNER_A, ref(payment, 0)));
        deposit(DAY, OWNER_A, ref(payment, 0));
        ok(undo(OWNER_A, ref(school.payment(payment), 0)));
        ok(clear(DAY, OWNER_A, ref(school.payment(payment), 0)));

        String rows = fixture.auditRows().toString();
        for (String value : List.of("77.123", "98765", "Secret", "BIAT", "Meriem", "meriem", "Ben Salah", "Testeur")) {
            assertThat(rows).doesNotContain(value);
            assertThat(output.getAll()).doesNotContain(value);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private static String id(JsonNode node) {
        return node.get("id").asString();
    }

    private static JsonNode receipt(JsonNode payment) {
        JsonNode receipt = payment.get("receipt");
        return Json.MAPPER.readTree(Json.write(Map.of(
                "academicYearLabel",
                receipt.get("academicYearLabel").asString(),
                "number",
                receipt.get("number").asInt())));
    }

    /** Of a payment as it was read. */
    private static Map<String, Object> ref(JsonNode payment, int index) {
        return Map.of(
                "id",
                id(payment.get("means").get(index)),
                "version",
                payment.get("version").asLong());
    }

    /** Of a line of the list. */
    private static Map<String, Object> ref(JsonNode item) {
        return Map.of("id", id(item), "version", item.get("paymentVersion").asLong());
    }

    private JsonNode reload(JsonNode item) {
        return elements(list("TO_DEPOSIT", "", OWNER_A).get("content")).stream()
                .filter(other -> id(other).equals(id(item)))
                .findFirst()
                .orElseThrow();
    }

    private MvcTestResult deposit(LocalDate date, TestUser user, Object... refs) {
        return batch("cheque-deposits", date, user, refs);
    }

    private MvcTestResult clear(LocalDate date, TestUser user, Object... refs) {
        return batch("cheque-clearings", date, user, refs);
    }

    private MvcTestResult undo(TestUser user, Object... refs) {
        return batch("cheque-deposits/undo", null, user, refs);
    }

    private MvcTestResult batch(String path, @Nullable LocalDate date, TestUser user, Object... refs) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put(
                "cheques",
                Stream.of(refs)
                        .map(ref -> ref instanceof JsonNode item ? ref(item) : ref)
                        .toList());
        if (date != null) {
            body.put("date", date);
        }
        return school.api.post(ApiCalls.establishment(ESTABLISHMENT_A1) + "/" + path, body, user, ORG_A);
    }

    private JsonNode list(String group, String query, TestUser user) {
        return school.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/cheques?group=" + group + query, user);
    }

    private static List<String> counts(JsonNode page) {
        return elements(page.get("counts")).stream()
                .map(item ->
                        item.get("group").asString() + " " + item.get("count").asInt())
                .toList();
    }

    private List<String> dates(String group) {
        return texts(group, "", "date");
    }

    private List<String> numbers(String group, String query) {
        return texts(group, query, "number");
    }

    private List<String> amounts(String query) {
        return texts("TO_DEPOSIT", query, "amount");
    }

    private List<String> texts(String group, String query, String field) {
        return elements(list(group, query, OWNER_A).get("content")).stream()
                .map(item -> item.get(field).asString())
                .toList();
    }

    private static List<String> actions(JsonNode node) {
        return elements(node.get("allowedActions")).stream()
                .map(JsonNode::asString)
                .toList();
    }
}
