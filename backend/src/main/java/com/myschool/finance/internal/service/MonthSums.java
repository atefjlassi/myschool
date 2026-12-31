package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.OpeningBalances;
import com.myschool.finance.internal.service.AccountRow.Label;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * One box of the payment table: everything a student must pay for one month (F-106 AC-46). Pure. The label is that of
 * {@link AccountRow#label} on the sums, and late as soon as one late installment has something left: the same as {@code
 * sumMoney} of the frontend.
 */
record MonthSums(
        BigDecimal total,
        Received received,
        BigDecimal left,
        @Nullable Label label) {

    /** The column "Avant": late amounts of earlier school years, and opening balances. */
    static final String BEFORE = "before";

    private static final Pattern MONTH = Pattern.compile("\\d{4}-\\d{2}");

    /**
     * The month of an installment: that of its period, or of its due date for a fee paid once or per term; an opening
     * balance is {@link #BEFORE} (F-110). The frontend
     * has the same rule ({@code monthOf}); both are tested with {@code docs/testing/fee-months.json}.
     */
    static String monthOf(String periodKey, LocalDate dueDate) {
        if (OpeningBalances.PERIOD.equals(periodKey)) {
            return BEFORE;
        }
        return MONTH.matcher(periodKey).matches() ? periodKey : FeePlanViews.month(dueDate);
    }

    static String monthOf(AccountRow row) {
        return monthOf(row.installment().periodKey(), row.installment().dueDate());
    }

    static boolean late(AccountRow row, LocalDate today) {
        return row.left().signum() > 0 && row.installment().dueDate().isBefore(today);
    }

    static MonthSums of(Collection<AccountRow> rows, LocalDate today) {
        BigDecimal total = FamilyMoney.sum(rows.stream(), AccountRow::amount);
        Received received = new Received(
                FamilyMoney.sum(rows.stream(), row -> row.received().paid()),
                FamilyMoney.sum(rows.stream(), row -> row.received().byCheque()),
                FamilyMoney.sum(rows.stream(), row -> row.received().byBill()));
        // the due date only decides between late and not late: any day before today is late
        boolean late = rows.stream().anyMatch(row -> late(row, today));
        return new MonthSums(
                total,
                received,
                total.subtract(received.total()),
                AccountRow.label(total, received, late ? today.minusDays(1) : today, today));
    }
}
