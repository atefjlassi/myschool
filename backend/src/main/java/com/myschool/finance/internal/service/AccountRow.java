package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.Locale;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * An installment with what it received (F-105). Always {@code amount = paid + covered + left} (business rule 2).
 *
 * @param matricule of its student
 */
record AccountRow(OwedInstallment installment, String matricule, SchoolYear year, Received received) {

    /** @param ended its last day has passed */
    record SchoolYear(UUID id, String label, boolean ended) {}

    /** AC-16, as in the contract ({@code InstallmentLabel}). */
    enum Label {
        PAID,
        COVERED_BY_CHEQUE,
        COVERED_BY_BILL,
        COVERED_BY_BOTH,
        LATE,
        PARTIAL,
        UPCOMING
    }

    /** AC-7: oldest due date, then matricule, then the order of the fees in the plan. */
    static final Comparator<AccountRow> OLDEST_FIRST = Comparator.comparing(
                    (AccountRow row) -> row.installment().dueDate())
            .thenComparing(row -> row.matricule().toUpperCase(Locale.ROOT))
            .thenComparing(row -> row.installment().feeOrder())
            .thenComparing(row -> row.installment().startDate())
            .thenComparing(AccountRow::id);

    UUID id() {
        return installment.id();
    }

    BigDecimal amount() {
        return installment.amount();
    }

    BigDecimal paid() {
        return received.paid();
    }

    BigDecimal covered() {
        return received.byCheque().add(received.byBill());
    }

    BigDecimal left() {
        return amount().subtract(paid()).subtract(covered());
    }

    @Nullable
    Label label(LocalDate today) {
        return label(amount(), received, installment.dueDate(), today);
    }

    /** AC-16: the first that fits; null when there is nothing to pay. Due today is not late. */
    static @Nullable Label label(BigDecimal amount, Received received, LocalDate dueDate, LocalDate today) {
        if (amount.signum() == 0) {
            return null;
        }
        BigDecimal left = amount.subtract(received.total());
        if (left.signum() <= 0) {
            boolean cheque = received.byCheque().signum() > 0;
            boolean bill = received.byBill().signum() > 0;
            return cheque && bill
                    ? Label.COVERED_BY_BOTH
                    : cheque ? Label.COVERED_BY_CHEQUE : bill ? Label.COVERED_BY_BILL : Label.PAID;
        }
        if (dueDate.isBefore(today)) {
            return Label.LATE;
        }
        return received.total().signum() > 0 ? Label.PARTIAL : Label.UPCOMING;
    }

    AccountRow withAmount(BigDecimal other) {
        return new AccountRow(installment.withAmount(other), matricule, year, received);
    }

    /** With one more live line on it. */
    AccountRow plus(Method method, boolean cashed, BigDecimal more) {
        Received now = cashed
                ? new Received(received.paid().add(more), received.byCheque(), received.byBill())
                : method == Method.CHEQUE
                        ? new Received(received.paid(), received.byCheque().add(more), received.byBill())
                        : new Received(
                                received.paid(),
                                received.byCheque(),
                                received.byBill().add(more));
        return new AccountRow(installment, matricule, year, now);
    }
}
