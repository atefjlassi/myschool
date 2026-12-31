package com.myschool.finance.internal.domain;

import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BrokenBarrierException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/**
 * F-105, "Always true, and who guards it": the database with the service bypassed. The statements run as the
 * application role, in the scope of a user, like a bug would.
 */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class PaymentInvariantsIT {

    private static final String NOT_ALLOWED = "42501";
    private static final String CHECK = "23514";
    private static final String LINE = "INSERT INTO payment_allocation (tenant_id, establishment_id, payment_means_id,"
            + " installment_id, amount, origin, student_id, fee_name_fr, period_key, due_date)"
            + " VALUES (?, ?, ?, ?, ?::numeric, 'PAYMENT', ?, 'x', '2026-10', DATE '2026-10-05')";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;
    private final JdbcClient jdbc;

    private PaymentSchool school;
    /** All credit: cash 200, cheque 100. */
    private UUID payment;

    private UUID cash;
    private UUID cheque;
    /** Tuition of October: 280.000. */
    private UUID october;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
        JsonNode saved = PaymentSchool.ok(school.record(
                school.request(
                        school.family, List.of(cash("200.000"), cheque("100.000", "1", "2026-10-05")), List.of()),
                OWNER_A));
        payment = id(saved);
        cash = id(saved.get("means").get(0));
        cheque = id(saved.get("means").get(1));
        october = school.installment(school.child1, "TUITION", "2026-10");
    }

    // Live lines <= amount of the installment
    @Test
    void installment_moreThanItsAmount_refused() {
        school.update("UPDATE installment SET amount = 150, corrected = true WHERE id = ?", october);

        assertRefused(CHECK, "ck_installment_live_amount", () -> line(cash, "150.001"));
        assertRefused(CHECK, "ck_installment_live_amount", () -> {
            line(cash, "100.000");
            line(cheque, "51.000");
        });
        assertThat(attempt(() -> line(cash, "150.000"))).isNull();
    }

    // ... also when the amount goes down, or the installment is cancelled, under a live line
    @Test
    void installment_loweredOrCancelledUnderALiveLine_refused() {
        assertThat(attempt(() -> line(cash, "150.000"))).isNull();

        assertRefused(
                CHECK,
                "ck_installment_live_amount",
                () -> run("UPDATE installment SET amount = 149.999, corrected = true WHERE id = ?", october));
        assertRefused(
                CHECK,
                "ck_installment_live_amount",
                () -> run(
                        "UPDATE installment SET status = 'CANCELLED', cancel_reason = 'REVIEW' WHERE id = ?", october));
        assertThat(attempt(() -> run("UPDATE installment SET amount = 150, corrected = true WHERE id = ?", october)))
                .isNull();
        // a live amount is always on an installment (AC-34)
        assertRefused(CHECK, "ck_payment_allocation_live", () -> run("DELETE FROM installment WHERE id = ?", october));
        // released: the line loses its link and keeps its copy
        assertThat(attempt(() -> {
                    release();
                    run("DELETE FROM installment WHERE id = ?", october);
                }))
                .isNull();
        assertThat(school.count(
                        "SELECT count(*) FROM payment_allocation WHERE installment_id IS NULL AND student_id = ?"
                                + " AND amount = 150",
                        school.child1))
                .isEqualTo(1);
    }

    // Live lines + refunds <= amount of the means
    @Test
    void means_moreThanItsAmount_refused() {
        assertRefused(CHECK, "ck_payment_means_used", () -> line(cheque, "100.001"));
        assertRefused(CHECK, "ck_payment_means_used", () -> {
            line(cash, "150.000");
            refund(cash, "50.001");
        });
        assertThat(attempt(() -> {
                    line(cash, "150.000");
                    refund(cash, "50.000");
                }))
                .isNull();
    }

    // A means rejected or returned, or a cancelled payment, gives nothing
    @Test
    void deadMeans_withALiveLine_refused() {
        String reject = "UPDATE payment_means SET status = 'REJECTED', status_date = DATE '2026-10-08',"
                + " rejection_reason = 'OTHER' WHERE id = ?";
        String cancel = "UPDATE payment SET cancelled_at = now(), cancelled_on = DATE '2026-10-08', cancelled_by = ?,"
                + " cancel_reason = 'x' WHERE id = ?";
        assertThat(attempt(() -> line(cheque, "100.000"))).isNull();

        assertRefused(CHECK, "ck_payment_means_used", () -> run(reject, cheque));
        assertRefused(CHECK, "ck_payment_means_used", () -> run(cancel, OWNER_A.id(), payment));
        assertThat(attempt(() -> {
                    release();
                    run(reject, cheque);
                }))
                .isNull();
        assertRefused(CHECK, "ck_payment_means_used", () -> line(cheque, "1.000"));
        assertThat(attempt(() -> run(cancel, OWNER_A.id(), payment))).isNull();
        assertRefused(CHECK, "ck_payment_means_used", () -> line(cash, "1.000"));
    }

    // F-106 AC-27: a deposit is for a cheque or a traite, and not for one given back
    @Test
    void deposit_ofCashOrReturned_refused() {
        String deposit = "UPDATE payment_means SET deposited_on = DATE '2026-10-05' WHERE id = ?";
        assertRefused(CHECK, "ck_payment_means_deposited", () -> run(deposit, cash));
        assertThat(attempt(() -> run(deposit, cheque))).isNull();
        assertRefused(
                CHECK,
                "ck_payment_means_deposited",
                () -> run(
                        "UPDATE payment_means SET status = 'RETURNED', status_date = DATE '2026-10-08',"
                                + " return_reason = 'x' WHERE id = ?",
                        cheque));
    }

    // Total = sum of the means, one receipt (AC-3, AC-41)
    @Test
    void payment_wrongTotalOrNoReceipt_refused() {
        assertRefused(CHECK, "ck_payment_means_total", () -> insertPayment("10.000", "9.999"));
        assertRefused(CHECK, "ck_payment_means_total", () -> insertPayment("10.000", null));
        assertRefused(CHECK, "ck_payment_receipt", () -> insertPayment("10.000", "10.000"));
        // one more means on a saved payment
        assertRefused(
                CHECK,
                "ck_payment_means_total",
                () -> run(
                        "INSERT INTO payment_means (tenant_id, establishment_id, payment_id, line_no, method, amount,"
                                + " number, means_date) VALUES (?, ?, ?, 3, 'TRANSFER', 1, 'x', DATE '2026-09-20')",
                        ORG_A,
                        ESTABLISHMENT_A1,
                        payment));
    }

    // F-110 AC-11: money paid before MySchool has no receipt, any other payment has one
    @Test
    void openingPayment_withAReceipt_refused() {
        assertThat(attempt(() -> insertPayment("10.000", "10.000", "OPENING"))).isNull();
        assertRefused(CHECK, "ck_payment_receipt", () -> insertPayment("10.000", "10.000", "RECEIVED"));
        assertRefused(CHECK, "ck_payment_receipt", () -> {
            UUID id = insertPayment("10.000", "10.000", "OPENING");
            run(
                    "INSERT INTO receipt (tenant_id, establishment_id, payment_id, academic_year_id, year_label, number,"
                            + " content, content_version) SELECT tenant_id, establishment_id, ?, academic_year_id,"
                            + " year_label, 99, content, content_version FROM receipt WHERE payment_id = ?",
                    id,
                    payment);
        });
    }

    // F-110: a debt from before has no fee, an installment of the plan has one
    @Test
    void opening_withAFeeOrPlanWithoutOne_refused() {
        String insert = "INSERT INTO installment (tenant_id, student_id, establishment_id, academic_year_id, origin,"
                + " period_key, start_date, end_date, due_date, list_amount, amount) SELECT tenant_id, student_id,"
                + " establishment_id, academic_year_id, ?, ?, start_date, end_date, due_date, 5, 5 FROM installment"
                + " WHERE id = ?";
        assertRefused(CHECK, "ck_installment_origin", () -> run(insert, "PLAN", "2026-09", october));
        assertRefused(CHECK, "ck_installment_origin", () -> run(insert, "OPENING", "2026-09", october));
        assertRefused(
                CHECK,
                "ck_installment_origin",
                () -> run("UPDATE installment SET origin = 'OPENING' WHERE id = ?", october));
        assertThat(attempt(() -> run(insert, "OPENING", "OPENING", october))).isNull();
        // AC-4: one for each student and establishment
        assertRefused("23505", "uq_installment_opening", () -> run(insert, "OPENING", "OPENING", october));
    }

    // Two transactions that forget every lock: the second one is stopped
    @Test
    void installment_twoTransactionsWithoutLocks_oneRefused() {
        CyclicBarrier written = new CyclicBarrier(2);

        List<CompletableFuture<@Nullable Throwable>> running = Stream.of(cash, cheque)
                .map(means -> CompletableFuture.supplyAsync(() -> attempt(() -> {
                    line(means, "100.000");
                    if (means.equals(cash)) {
                        line(means, "100.000");
                    }
                    await(written);
                })))
                .toList();
        List<Throwable> failures = running.stream()
                .map(CompletableFuture::join)
                .filter(java.util.Objects::nonNull)
                .toList();

        // 200 + 100 on 280
        assertThat(failures).hasSize(1);
        assertThat(sqlState(failures.getFirst())).isEqualTo(CHECK);
        assertThat(school.amount("SELECT sum(amount) FROM payment_allocation WHERE installment_id = ?", october))
                .isLessThanOrEqualTo(new java.math.BigDecimal("280.000"));
    }

    // AC-37: nothing is deleted, and only the cancel, status, release and opening columns change
    @Test
    void appRole_neverEditsNorDeletes() {
        for (String table : List.of(
                "payment",
                "payment_means",
                "payment_means_status",
                "payment_means_deposit",
                "payment_allocation",
                "credit_use",
                "refund",
                "refund_line",
                "receipt",
                "receipt_counter")) {
            assertRefused(NOT_ALLOWED, "", () -> run("DELETE FROM " + table));
        }
        for (String update : List.of(
                "payment SET total = 1",
                "payment SET recorded_by = NULL",
                "payment SET request_hash = 'x'",
                "payment SET one_click = true",
                "payment SET origin = 'OPENING'",
                "opening_balance_change SET amount_after = 1",
                "payment_means SET amount = 1",
                "payment_means SET number = 'x'",
                "payment_allocation SET amount = 1",
                "payment_allocation SET installment_id = NULL",
                "payment_means_status SET effective_date = now()",
                "payment_means_deposit SET deposited_on = now()",
                "refund SET amount = 1",
                "refund_line SET amount = 1",
                "receipt SET content = '{}'",
                "receipt SET number = 9")) {
            assertRefused(NOT_ALLOWED, "", () -> run("UPDATE " + update));
        }
    }

    // AC-58: every new table, read and written by another organization
    @Test
    void otherOrganization_seesAndWritesNothing() {
        assertThat(attempt(() -> {
                    line(cheque, "10.000");
                    refund(cash, "10.000");
                    run(
                            "INSERT INTO payment_means_status (tenant_id, payment_means_id, from_status, to_status,"
                                    + " effective_date, changed_at) VALUES (?, ?, 'RECEIVED', 'CLEARED', DATE '2026-10-05', now())",
                            ORG_A,
                            cheque);
                    run(
                            "INSERT INTO payment_means_deposit (tenant_id, payment_means_id, deposited_on, changed_at)"
                                    + " VALUES (?, ?, DATE '2026-10-05', now())",
                            ORG_A,
                            cheque);
                    run(
                            "INSERT INTO credit_use (tenant_id, establishment_id, family_id, idempotency_key, request_hash,"
                                    + " recorded_at) VALUES (?, ?, ?, ?, 'x', now())",
                            ORG_A,
                            ESTABLISHMENT_A1,
                            school.family,
                            UUID.randomUUID());
                }))
                .isNull();
        for (String table : List.of(
                "payment",
                "payment_means",
                "payment_means_status",
                "payment_means_deposit",
                "payment_allocation",
                "credit_use",
                "refund",
                "refund_line",
                "receipt",
                "receipt_counter")) {
            assertThat(countAs(ORG_A, OWNER_A, table)).as(table).isPositive();
            assertThat(countAs(ORG_B, OWNER_B, table)).as(table).isZero();
        }
        // a line written by B on the means of A
        Throwable refused = catchThrowable(() -> fixture.asTenant(ORG_B, OWNER_B, () -> {
            line(cash, "1.000");
            return null;
        }));
        assertThat(sqlState(refused)).isEqualTo(NOT_ALLOWED);
    }

    // ---------------------------------------------------------------------------------- helpers

    private static UUID id(JsonNode node) {
        return UUID.fromString(node.get("id").asString());
    }

    private void line(UUID means, String amount) {
        run(LINE, ORG_A, ESTABLISHMENT_A1, means, october, amount, school.child1);
    }

    private void release() {
        run(
                "UPDATE payment_allocation SET released_at = now(), released_by = ?, release_reason ="
                        + " 'INSTALLMENT_RELEASED' WHERE released_at IS NULL",
                OWNER_A.id());
    }

    private void refund(UUID means, String amount) {
        UUID refund = UUID.randomUUID();
        run(
                "INSERT INTO refund (id, tenant_id, establishment_id, family_id, amount, method, refund_date,"
                        + " recorded_on, reason, idempotency_key, request_hash, recorded_at) VALUES (?, ?, ?, ?, ?::numeric, 'CASH',"
                        + " DATE '2026-09-20', DATE '2026-09-20', 'x', ?, 'x', now())",
                refund,
                ORG_A,
                ESTABLISHMENT_A1,
                school.family,
                amount,
                UUID.randomUUID());
        run(
                "INSERT INTO refund_line (tenant_id, establishment_id, refund_id, payment_means_id, amount)"
                        + " VALUES (?, ?, ?, ?, ?::numeric)",
                ORG_A,
                ESTABLISHMENT_A1,
                refund,
                means,
                amount);
    }

    private UUID insertPayment(String total, @Nullable String means) {
        return insertPayment(total, means, "RECEIVED");
    }

    private UUID insertPayment(String total, @Nullable String means, String origin) {
        UUID id = UUID.randomUUID();
        run(
                "INSERT INTO payment (id, tenant_id, establishment_id, family_id, payer_last_name_fr,"
                        + " payer_first_name_fr, payment_date, total, recorded_at, recorded_on, recorded_by,"
                        + " idempotency_key, request_hash, origin) VALUES (?, ?, ?, ?, 'A', 'B', DATE '2026-09-20',"
                        + " ?::numeric, now(), DATE '2026-09-20', ?, ?, 'x', ?)",
                id,
                ORG_A,
                ESTABLISHMENT_A1,
                school.family,
                total,
                OWNER_A.id(),
                UUID.randomUUID(),
                origin);
        if (means != null) {
            run(
                    "INSERT INTO payment_means (tenant_id, establishment_id, payment_id, line_no, method, amount)"
                            + " VALUES (?, ?, ?, 1, 'CASH', ?::numeric)",
                    ORG_A,
                    ESTABLISHMENT_A1,
                    id,
                    means);
        }
        return id;
    }

    private void run(String sql, Object... params) {
        jdbc.sql(sql).params(List.of(params)).update();
    }

    private long countAs(UUID tenant, TenantFixture.TestUser user, String table) {
        return fixture.asTenant(
                tenant,
                user,
                () -> jdbc.sql("SELECT count(*) FROM " + table)
                        .query(Long.class)
                        .single());
    }

    /** One transaction of the application role; what stopped it, or null. */
    private @Nullable Throwable attempt(Runnable work) {
        return catchThrowable(() -> fixture.asTenant(ORG_A, OWNER_A, () -> {
            work.run();
            return null;
        }));
    }

    private void assertRefused(String sqlState, String constraint, Runnable work) {
        Throwable failure = attempt(work);
        assertThat(failure).as(constraint).isNotNull();
        assertThat(sqlState(failure)).as(constraint + " " + failure).isEqualTo(sqlState);
        assertThat(root(failure).getMessage()).contains(constraint);
    }

    private static String sqlState(Throwable failure) {
        return root(failure).getSQLState();
    }

    private static SQLException root(Throwable failure) {
        Throwable cause = failure;
        while (cause != null && !(cause instanceof SQLException)) {
            cause = cause.getCause();
        }
        assertThat(cause).as(String.valueOf(failure)).isNotNull();
        return (SQLException) cause;
    }

    private static void await(CyclicBarrier barrier) {
        try {
            barrier.await(20, java.util.concurrent.TimeUnit.SECONDS);
        } catch (InterruptedException | BrokenBarrierException | java.util.concurrent.TimeoutException e) {
            throw new IllegalStateException(e);
        }
    }
}
