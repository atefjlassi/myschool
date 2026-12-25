package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.DAY;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.PaymentSchool.transfer;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-105 AC-40, AC-53..AC-56: cancelled payments and refunds, and the cash desk of a day. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class PaymentJournalIT {

    private static final LocalDate NEXT = DAY.plusDays(1);
    private static final LocalDate LAST = DAY.plusDays(2);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    // AC-53..AC-56: per person and method; refunds and cancellations on their own day; a past day never changes
    @Test
    void cashDesk_threeDays() {
        Map<String, Object> dated =
                school.request(school.family, List.of(cash("300.000"), cheque("50.000", "1", "2026-10-05")), List.of());
        dated.put("paymentDate", DAY.minusDays(1));
        JsonNode bySecretary = ok(school.record(dated, SECRETARY_A1));
        JsonNode byOwner = ok(school.record(
                school.request(
                        school.family, List.of(cash("200.000"), transfer("70.000", "V", "2026-09-20")), List.of()),
                OWNER_A));

        JsonNode day = desk(DAY, ACCOUNTANT_A1);
        assertThat(day.get("ownOnly").asBoolean()).isFalse();
        assertCash(day, "500.000", "0.000", "0.000", "500.000");
        assertThat(day.get("total").asString()).isEqualTo("620.000");
        assertThat(amounts(day.get("totals"))).containsExactly("CASH 500.000", "CHEQUE 50.000", "TRANSFER 70.000");
        assertThat(elements(day.get("people")).stream()
                        .map(item -> item.get("person").get("displayName").asString() + " "
                                + item.get("total").asString() + " " + amounts(item.get("amounts"))))
                .containsExactly(
                        "Owner A 270.000 [CASH 200.000, TRANSFER 70.000]",
                        "Secretary A1 350.000 [CASH 300.000, CHEQUE 50.000]");
        // typed today with the date of yesterday: in the list of today, with its own date
        assertThat(elements(day.get("payments")).stream()
                        .map(item -> item.get("paymentDate").asString()))
                .containsExactlyInAnyOrder("2026-09-19", "2026-09-20");
        assertThat(desk(DAY.minusDays(1), OWNER_A).get("payments")).isEmpty();

        // the next day: a cash refund, one by transfer, and the payment of the secretary cancelled by the director
        clock.set(NEXT);
        JsonNode refund = ok(school.refund(school.refundRequest("120.000", "CASH"), OWNER_A));
        ok(school.cancelRefund(refund, OWNER_A)); // the same day: nothing
        ok(school.cancel(school.payment(bySecretary), DIRECTOR_A1));
        JsonNode cashRefund = ok(school.refund(school.refundRequest("30.000", "CASH"), OWNER_A));
        ok(school.refund(school.refundRequest("10.000", "TRANSFER"), OWNER_A));

        JsonNode next = desk(NEXT, OWNER_A);
        assertCash(next, "0.000", "30.000", "300.000", "-330.000");
        assertThat(movements(next))
                .containsExactlyInAnyOrder(
                        "PAYMENT_CANCELLED -350.000",
                        "REFUND -120.000",
                        "REFUND_CANCELLED 120.000",
                        "REFUND -30.000",
                        "REFUND -10.000");
        assertThat(next.get("payments")).isEmpty();
        // AC-54: the past day is the same, with a mark on the line
        JsonNode past = desk(DAY, ACCOUNTANT_A1);
        for (String field : List.of("cash", "people", "totals", "total", "movements")) {
            assertThat(past.get(field)).as(field).isEqualTo(day.get(field));
        }
        assertThat(elements(past.get("payments")).stream()
                        .filter(item -> !item.get("cancelledAt").isNull())
                        .map(item -> item.get("id").asString()))
                .containsExactly(bySecretary.get("id").asString());

        // AC-55: a cash refund cancelled later comes back on the day it is cancelled
        clock.set(LAST);
        ok(school.cancelRefund(cashRefund, OWNER_A));
        assertCash(desk(LAST, OWNER_A), "0.000", "-30.000", "0.000", "30.000");
        assertCash(desk(NEXT, OWNER_A), "0.000", "30.000", "300.000", "-330.000");
        assertThat(byOwner.get("receipt").get("number").asInt()).isEqualTo(2);
    }

    // AC-56: a secretary sees their own payments, and the cancellation of one of them by someone else; no refund
    @Test
    void cashDesk_secretary_ownOnly() {
        JsonNode mine =
                ok(school.record(school.request(school.family, List.of(cash("300.000")), List.of()), SECRETARY_A1));
        JsonNode other = ok(school.record(school.request(school.family, List.of(cash("200.000")), List.of()), OWNER_A));
        ok(school.refund(school.refundRequest("40.000", "CASH"), OWNER_A));
        ok(school.cancelRefund(school.payment(mine).get("refunds").get(0), OWNER_A));
        ok(school.refund(school.refundRequest("40.000", "CASH"), OWNER_A));
        assertCash(desk(DAY, OWNER_A), "500.000", "40.000", "0.000", "460.000");
        JsonNode refund = school.payment(mine).get("refunds").get(0);
        ok(school.cancelRefund(refund, OWNER_A));
        ok(school.cancel(school.payment(mine), DIRECTOR_A1));
        ok(school.cancel(school.payment(other), DIRECTOR_A1));

        JsonNode day = desk(DAY, SECRETARY_A1);

        assertThat(day.get("ownOnly").asBoolean()).isTrue();
        assertThat(elements(day.get("payments")).stream()
                        .map(item -> item.get("id").asString()))
                .containsExactly(mine.get("id").asString());
        assertThat(movements(day)).containsExactly("PAYMENT_CANCELLED -300.000");
        assertThat(day.get("cash").get("refunded").isNull()).isTrue();
        assertThat(day.get("cash").get("cancelled").asString()).isEqualTo("300.000");
        assertThat(day.get("cash").get("net").asString()).isEqualTo("0.000");
        assertThat(day.get("people")).hasSize(1);
    }

    // The day is the day in Tunisia; it is never in the future
    @Test
    void cashDesk_midnightInTunis() {
        clock.set(Instant.parse("2026-10-01T22:59:00Z"));
        JsonNode before = school.paid(List.of(cash("10.000")));
        clock.set(Instant.parse("2026-10-01T23:01:00Z"));
        school.paid(List.of(cash("20.000")));
        ok(school.cancel(school.payment(before), OWNER_A));

        assertCash(desk(LocalDate.of(2026, 10, 1), OWNER_A), "10.000", "0.000", "0.000", "10.000");
        JsonNode today = ok(school.api.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/cash-desk", OWNER_A, ORG_A));
        assertThat(today.get("day").asString()).isEqualTo("2026-10-02");
        assertCash(today, "20.000", "0.000", "10.000", "10.000");
        assertThat(StudentCalls.errors(school.api.get(
                        ApiCalls.establishment(ESTABLISHMENT_A1) + "/cash-desk?day=2026-10-03", OWNER_A, ORG_A)))
                .containsExactly("day:validation.invalid");
    }

    // AC-40: every cancelled payment and refund, with who and why, and "same person"
    @Test
    void reversals_listAndFilters() {
        JsonNode one =
                ok(school.record(school.request(school.family, List.of(cash("100.000")), List.of()), SECRETARY_A1));
        UUID other = school.family();
        school.child(other, "00300", "Omar", "عمر");
        JsonNode two = school.paid(other, List.of(cash("55.000")));
        ok(school.cancel(school.payment(two), OWNER_A));
        clock.set(NEXT);
        JsonNode refund = ok(school.refund(school.refundRequest("60.000", "CHEQUE"), DIRECTOR_A1));

        JsonNode page = reversals("", SECRETARY_A1);
        assertThat(page.get("page").get("totalElements").asInt()).isEqualTo(2);
        assertThat(page.get("people")).hasSize(2);
        JsonNode first = page.get("content").get(0);
        assertThat(first.get("type").asString()).isEqualTo("REFUND");
        assertThat(first.get("refundId").asString()).isEqualTo(refund.get("id").asString());
        assertThat(first.get("paymentId").asString()).isEqualTo(one.get("id").asString());
        assertThat(first.get("method").asString()).isEqualTo("CHEQUE");
        assertThat(first.get("amount").asString()).isEqualTo("60.000");
        assertThat(first.get("refundCancelled").asBoolean()).isFalse();
        JsonNode second = page.get("content").get(1);
        assertThat(second.get("type").asString()).isEqualTo("CANCELLED_PAYMENT");
        assertThat(second.get("receipt").get("number").asInt()).isEqualTo(2);
        assertThat(second.get("samePerson").asBoolean()).isTrue();
        assertThat(second.get("reason").asString()).isEqualTo("Motif secret");

        assertThat(types("?q=meriem")).containsExactly("REFUND");
        assertThat(types("?q=00300")).containsExactly("CANCELLED_PAYMENT");
        assertThat(types("?q=00001")).containsExactly("REFUND");
        assertThat(types("?q=00002")).containsExactly("CANCELLED_PAYMENT");
        assertThat(types("?from=" + NEXT)).containsExactly("REFUND");
        assertThat(types("?to=" + DAY)).containsExactly("CANCELLED_PAYMENT");
        assertThat(types("?person=" + OWNER_A.id())).containsExactly("CANCELLED_PAYMENT");
        assertThat(types("?family=" + school.family)).containsExactly("REFUND");
        assertThat(types("?page=1&size=1")).containsExactly("CANCELLED_PAYMENT");
        ok(school.cancelRefund(refund, OWNER_A));
        assertThat(reversals("", OWNER_A)
                        .get("content")
                        .get(0)
                        .get("refundCancelled")
                        .asBoolean())
                .isTrue();
    }

    // ---------------------------------------------------------------------------------- helpers

    private JsonNode desk(LocalDate day, TestUser user) {
        return school.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/cash-desk?day=" + day, user);
    }

    private JsonNode reversals(String query, TestUser user) {
        return school.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/payment-reversals" + query, user);
    }

    private List<String> types(String query) {
        return elements(reversals(query, OWNER_A).get("content")).stream()
                .map(item -> item.get("type").asString())
                .toList();
    }

    private static void assertCash(JsonNode desk, String received, String refunded, String cancelled, String net) {
        JsonNode cash = desk.get("cash");
        assertThat(List.of("received", "refunded", "cancelled", "net").stream()
                        .map(field -> cash.get(field).asString()))
                .containsExactly(received, refunded, cancelled, net);
    }

    private static List<String> amounts(JsonNode amounts) {
        return elements(amounts).stream()
                .map(item ->
                        item.get("method").asString() + " " + item.get("amount").asString())
                .toList();
    }

    private static List<String> movements(JsonNode desk) {
        return elements(desk.get("movements")).stream()
                .map(item ->
                        item.get("type").asString() + " " + item.get("amount").asString())
                .toList();
    }
}
