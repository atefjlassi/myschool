package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-105, "Locks and concurrency": several requests at the same moment, for real. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class PaymentConcurrencyIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    // AC-13: a double click
    @Test
    void record_sameKeyAtTheSameTime_onePayment() {
        Map<String, Object> request = school.request(List.of(cash("500.000")));

        List<MvcTestResult> results = together(IntStream.range(0, 4)
                .<Supplier<MvcTestResult>>mapToObj(i -> () -> school.record(request, SECRETARY_A1))
                .toList());

        assertThat(results.stream()
                        .map(result -> ok(result).get("id").asString())
                        .distinct())
                .hasSize(1);
        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM receipt")).isEqualTo(1);
        assertThat(school.count("SELECT last_number FROM receipt_counter")).isEqualTo(1);
    }

    // AC-13: the same key for two families: the second is refused, never lost in silence
    @Test
    void record_sameKeyTwoFamilies_oneRefused() {
        UUID other = school.family();
        school.child(other, "00300", "Omar", "عمر");
        Map<String, Object> one = school.request(List.of(cash("500.000")));
        Map<String, Object> two = school.request(ESTABLISHMENT_A1, other, List.of(cash("500.000")));
        two.put("idempotencyKey", one.get("idempotencyKey"));

        List<MvcTestResult> results =
                together(List.of(() -> school.record(one, SECRETARY_A1), () -> school.record(two, OWNER_A)));

        assertThat(statuses(results)).containsExactlyInAnyOrder(201, 409);
        assertThat(codes(results)).containsExactly("payment.keyReused");
        assertThat(school.count("SELECT count(*) FROM receipt")).isEqualTo(1);
        assertThat(school.count("SELECT last_number FROM receipt_counter")).isEqualTo(1);
    }

    // AC-15: nothing is paid twice
    @Test
    void record_sameInstallmentTwoUsers_secondGetsConflict() {
        Map<String, Object> one = school.request(List.of(cash("500.000")));
        Map<String, Object> two = school.request(List.of(cash("430.000")));

        List<MvcTestResult> results =
                together(List.of(() -> school.record(one, SECRETARY_A1), () -> school.record(two, DIRECTOR_A1)));

        assertThat(statuses(results)).containsExactlyInAnyOrder(201, 409);
        assertThat(codes(results)).containsExactly("resource.conflict");
        assertSums();
        // and a new proposal works
        school.paid(List.of(cash("1.000")));
    }

    // AC-25: the same credit used twice at the same moment
    @Test
    void useCredit_twoClicks_notUsedTwice() {
        school.child1 = null;
        UUID family = school.family();
        UUID child = school.child(family, "00300", "Omar", "عمر");
        school.paid(family, List.of(cash("100.000")));
        school.enroll(child, school.year, school.level);
        school.family = family;
        List<JsonNode> rows = elements(school.account(OWNER_A).get("installments"));

        List<MvcTestResult> results = together(List.of(
                () -> school.useCredit(
                        UUID.randomUUID(), List.of(PaymentSchool.line(rows.get(0), "80.000")), SECRETARY_A1),
                () -> school.useCredit(
                        UUID.randomUUID(), List.of(PaymentSchool.line(rows.get(1), "80.000")), DIRECTOR_A1)));

        assertThat(statuses(results)).containsExactlyInAnyOrder(201, 409);
        assertThat(codes(results)).containsExactly("creditUse.exceedsCredit");
        assertSums();
    }

    // AC-22: a cheque put back while its installments are paid again: one sees the other
    @RepeatedTest(2)
    void putBack_andNewPayment_sumsHold() {
        JsonNode payment = ok(school.record(school.request(PaymentSchool.exampleMeans()), OWNER_A));
        ok(school.status(payment, 1, "reject", PaymentSchool.DAY, OWNER_A));
        Map<String, Object> request = school.request(List.of(cash("622.000")));

        List<MvcTestResult> results = together(List.of(
                () -> school.status(payment, 1, "put-back", null, OWNER_A),
                () -> school.record(request, SECRETARY_A1)));

        assertThat(results.getFirst().getResponse().getStatus()).isEqualTo(200);
        assertThat(results.getLast().getResponse().getStatus()).isIn(201, 409);
        String credit = school.account(OWNER_A).get("balance").get("credit").asString();
        // refused: the cheque covers again; accepted first: the cheque is all credit
        assertThat(credit).isEqualTo(results.getLast().getResponse().getStatus() == 409 ? "0.000" : "622.000");
        assertSums();
    }

    // AC-38: a payment cancelled while its credit is used
    @RepeatedTest(2)
    void cancel_andUseOfItsCredit_sumsHold() {
        JsonNode payment =
                ok(school.record(school.request(school.family, List.of(cash("100.000")), List.of()), OWNER_A));
        JsonNode row = school.account(OWNER_A).get("installments").get(0);

        List<MvcTestResult> results = together(List.of(
                () -> school.cancel(payment, OWNER_A),
                () -> school.useCredit(UUID.randomUUID(), List.of(PaymentSchool.line(row, "100.000")), SECRETARY_A1)));

        // cancelled first: no credit any more. Used first: cancelled with what the credit paid, or refused as stale
        assertThat(statuses(results)).isIn(List.of(200, 409), List.of(409, 201), List.of(200, 201));
        assertThat(codes(results)).isSubsetOf("creditUse.exceedsCredit", "resource.conflict");
        assertSums();
    }

    // AC-27: two refunds of the same credit
    @Test
    void twoRefunds_notRefundedTwice() {
        ok(school.record(school.request(school.family, List.of(cash("100.000")), List.of()), OWNER_A));

        List<MvcTestResult> results = together(List.of(
                () -> school.refund(school.refundRequest("80.000", "CASH"), OWNER_A),
                () -> school.refund(school.refundRequest("80.000", "CASH"), DIRECTOR_A1)));

        assertThat(statuses(results)).containsExactlyInAnyOrder(201, 409);
        assertThat(codes(results)).containsExactly("refund.exceedsCredit");
        assertThat(school.amount("SELECT sum(amount) FROM refund_line")).isEqualByComparingTo("80.000");
        assertSums();
    }

    // AC-30: an archive that releases, while a payment is recorded or a cheque of the student is rejected
    @RepeatedTest(2)
    void archiveWithRelease_andOtherMoney_sumsHold() {
        JsonNode payment = school.paid(List.of(cash("832.000"), PaymentSchool.cheque("3000.000", "9", "2026-10-05")));
        Map<String, Object> request = school.request(List.of(cash("1000.000")));
        long version = school.get(StudentCalls.student(school.child1), OWNER_A)
                .get("version")
                .asLong();

        List<MvcTestResult> results = together(List.of(
                () -> school.api.post(
                        StudentCalls.student(school.child1) + "/archive",
                        Map.of(
                                "version",
                                version,
                                "archivedOn",
                                PaymentSchool.DAY,
                                "reason",
                                "LEFT",
                                "paidInstallmentsChoice",
                                "RELEASE"),
                        OWNER_A,
                        ORG_A),
                () -> school.record(request, SECRETARY_A1),
                () -> school.status(payment, 1, "reject", PaymentSchool.DAY, OWNER_A)));

        assertThat(statuses(results).getFirst()).isEqualTo(200);
        assertThat(statuses(results.subList(1, 3))).isSubsetOf(200, 201, 409);
        assertThat(codes(results)).isSubsetOf("resource.conflict", "payment.exceedsInstallment");
        assertSums();
        assertThat(school.count(
                        "SELECT count(*) FROM installment WHERE student_id = ? AND status = 'ACTIVE' AND due_date >"
                                + " DATE '2026-10-01'",
                        school.child1))
                .isZero();
    }

    // "Locks": two brothers of a third child archived at the same time, one payment on both. The older one has a
    // place next year too: his departure takes the ranks, then the money of that year. The other one must not hold
    // that money while waiting for the ranks.
    @Test
    void twoBrothersArchivedWithRelease_onePaymentOnBoth_noDeadlock() {
        school.enroll(school.child(school.family, "00133", "Amine", "أمين"), school.year, school.level);
        String registration = registrationNextYear(school.child1);
        String october = school.installment(school.child2, "TUITION", "2026-10").toString();
        ok(school.record(
                school.request(
                        school.family,
                        List.of(cash("402.000")),
                        List.of(
                                PaymentSchool.line(october, "252.000", "252.000"),
                                PaymentSchool.line(registration, "150.000", "150.000"))),
                OWNER_A));

        List<CompletableFuture<MvcTestResult>> running = fixture.asOwner(() -> {
            fixture.owner()
                    .sql("SELECT pg_advisory_xact_lock(hashtextextended('fee-rank:' || ?::text, 0))::text")
                    .param(ORG_A)
                    .query()
                    .listOfRows();
            CompletableFuture<MvcTestResult> older = archiveWithRelease(school.child1);
            awaitWaiting(1);
            CompletableFuture<MvcTestResult> younger = archiveWithRelease(school.child2);
            awaitWaiting(2);
            return List.of(older, younger);
        });

        List<MvcTestResult> results =
                running.stream().map(CompletableFuture::join).toList();
        assertThat(statuses(results)).containsExactly(200, 200);
        assertThat(school.account(OWNER_A).get("balance").get("credit").asString())
                .isEqualTo("402.000");
        assertSums();
    }

    private String registrationNextYear(UUID student) {
        clock.set(PaymentSchool.OPENING);
        UUID next = school.year(ESTABLISHMENT_A1, 2027);
        UUID level = new EnrollmentTestData(fixture).level(ORG_A, ESTABLISHMENT_A1, next, CatalogIds.PRIMARY_1, "1B");
        ok(school.api.post(PaymentSchool.planUri(ESTABLISHMENT_A1, next), Map.of(), OWNER_A, ORG_A));
        school.price(ESTABLISHMENT_A1, next, level, "REGISTRATION", "150.000");
        school.price(ESTABLISHMENT_A1, next, level, "TUITION", "280.000");
        school.activate(ESTABLISHMENT_A1, next);
        clock.set(PaymentSchool.DAY);
        school.enroll(student, next, level);
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT i.id::text FROM installment i JOIN fee f ON f.id = i.fee_id"
                        + " WHERE i.academic_year_id = ? AND f.kind = 'REGISTRATION'")
                .param(next)
                .query(String.class)
                .single());
    }

    private CompletableFuture<MvcTestResult> archiveWithRelease(UUID student) {
        long version = school.get(StudentCalls.student(student), OWNER_A)
                .get("version")
                .asLong();
        return CompletableFuture.supplyAsync(
                () -> school.api.post(
                        StudentCalls.student(student) + "/archive",
                        Map.of(
                                "version",
                                version,
                                "archivedOn",
                                PaymentSchool.DAY,
                                "reason",
                                "LEFT",
                                "paidInstallmentsChoice",
                                "RELEASE"),
                        OWNER_A,
                        ORG_A),
                command -> new Thread(command).start());
    }

    /** Until this number of requests wait for the ranks. */
    private void awaitWaiting(int requests) {
        for (int i = 0; i < 600; i++) {
            long waiting = fixture.owner()
                    .sql("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted")
                    .query(Long.class)
                    .single();
            if (waiting >= requests) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
        throw new AssertionError("Not waiting for the ranks");
    }

    // AC-42: numbers in a row, without gap
    @Test
    void record_manyFamilies_numbersInARow() {
        List<Map<String, Object>> requests = IntStream.range(0, 8)
                .mapToObj(i -> {
                    UUID family = school.family();
                    school.child(family, "0070" + i, "Enfant", "طفل");
                    return school.request(ESTABLISHMENT_A1, family, List.of(cash("10.000")));
                })
                .toList();

        List<MvcTestResult> results = together(requests.stream()
                .<Supplier<MvcTestResult>>map(request -> () -> school.record(request, SECRETARY_A1))
                .toList());

        assertThat(results.stream()
                        .map(result -> ok(result).get("receipt").get("number").asInt()))
                .containsExactlyInAnyOrder(1, 2, 3, 4, 5, 6, 7, 8);
    }

    // AC-41, AC-42: a failure after the number: no payment, no receipt, and the number is given back
    @Test
    void record_failsAfterTheNumber_numberGivenBack() {
        school.paid(List.of(cash("10.000")));
        Map<String, Object> request = school.request(List.of(cash("20.000")));
        school.update("CREATE FUNCTION test_refuse() RETURNS trigger LANGUAGE plpgsql AS"
                + " $$ BEGIN RAISE EXCEPTION 'test'; END $$");
        school.update(
                "CREATE TRIGGER test_refuse BEFORE INSERT ON receipt FOR EACH ROW EXECUTE FUNCTION test_refuse()");
        try {
            assertProblem(school.record(request, SECRETARY_A1), HttpStatus.INTERNAL_SERVER_ERROR, "server.error");
        } finally {
            school.update("DROP TRIGGER test_refuse ON receipt");
            school.update("DROP FUNCTION test_refuse()");
        }
        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM payment_means")).isEqualTo(1);
        assertThat(school.count("SELECT last_number FROM receipt_counter")).isEqualTo(1);

        assertThat(ok(school.record(request, SECRETARY_A1))
                        .get("receipt")
                        .get("number")
                        .asInt())
                .isEqualTo(2);
    }

    // "Locks": an archive or a price change during a payment: one sees the other, and every sum holds
    @RepeatedTest(3)
    void record_withArchiveAndPriceChange_sumsHold() {
        Map<String, Object> request = school.request(List.of(cash("4000.000")));
        long version = school.get(StudentCalls.student(school.child1), OWNER_A)
                .get("version")
                .asLong();

        List<MvcTestResult> results = together(List.of(
                () -> school.record(request, SECRETARY_A1),
                () -> school.api.post(
                        StudentCalls.student(school.child1) + "/archive",
                        Map.of("version", version, "archivedOn", PaymentSchool.DAY, "reason", "LEFT"),
                        OWNER_A,
                        ORG_A),
                () -> school.changePrice("TUITION", "200.000", YearMonth.of(2026, 10))));

        assertThat(statuses(results.subList(0, 1))).isSubsetOf(201, 409);
        assertThat(statuses(results.subList(1, 3))).containsOnly(200);
        if (results.getFirst().getResponse().getStatus() == 409) {
            assertThat(codes(results)).containsExactly("resource.conflict");
        } else {
            assertThat(school.amount("SELECT sum(amount) FROM payment_allocation WHERE released_at IS NULL"))
                    .isEqualByComparingTo("4000.000");
        }
        assertSums();
    }

    // ---------------------------------------------------------------------------------- helpers

    private static List<MvcTestResult> together(List<Supplier<MvcTestResult>> calls) {
        CountDownLatch start = new CountDownLatch(1);
        List<CompletableFuture<MvcTestResult>> running = new ArrayList<>();
        for (Supplier<MvcTestResult> call : calls) {
            running.add(CompletableFuture.supplyAsync(
                    () -> {
                        try {
                            start.await();
                        } catch (InterruptedException e) {
                            throw new IllegalStateException(e);
                        }
                        return call.get();
                    },
                    command -> new Thread(command).start()));
        }
        start.countDown();
        return running.stream().map(CompletableFuture::join).toList();
    }

    private static List<Integer> statuses(List<MvcTestResult> results) {
        return results.stream().map(result -> result.getResponse().getStatus()).toList();
    }

    private static List<String> codes(List<MvcTestResult> results) {
        return results.stream()
                .filter(result -> result.getResponse().getStatus() >= 400)
                .map(result -> Json.body(result).get("code").asString())
                .toList();
    }

    /** "Always true" 2, read without the service. */
    private void assertSums() {
        Stream.of(
                        "SELECT count(*) FROM installment i WHERE (SELECT COALESCE(sum(a.amount), 0) FROM"
                                + " payment_allocation a WHERE a.installment_id = i.id AND a.released_at IS NULL)"
                                + " > CASE WHEN i.status = 'ACTIVE' THEN i.amount ELSE 0 END",
                        "SELECT count(*) FROM payment_means m WHERE (SELECT COALESCE(sum(a.amount), 0) FROM"
                                + " payment_allocation a WHERE a.payment_means_id = m.id AND a.released_at IS NULL)"
                                + " > (SELECT CASE WHEN p.cancelled_at IS NOT NULL OR m.status IN ('REJECTED',"
                                + " 'RETURNED') THEN 0 ELSE m.amount END FROM payment p WHERE p.id = m.payment_id)")
                .forEach(sql -> assertThat(school.count(sql)).isZero());
    }
}
