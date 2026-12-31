package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.OpeningBalances.Kind;
import java.math.BigDecimal;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * The balance of one line of the Excel file (F-110 AC-26). Pure. The browser has the same calculation, because the user
 * corrects amounts on the page; both are tested with {@code docs/testing/opening-balances.json}.
 */
final class OpeningCalculation {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);

    /**
     * A month before the first one billed.
     *
     * @param counts false: a dash, the month is not for this student
     * @param received null = empty
     */
    record Month(boolean counts, @Nullable BigDecimal received) {}

    /** {@code kind} null = up to date, and {@code amount} is null too. */
    record Result(@Nullable Kind kind, @Nullable BigDecimal amount) {}

    private OpeningCalculation() {}

    /** To pay per month × the months that count, plus the rest owed, less everything paid. */
    static Result of(
            BigDecimal monthly, List<Month> months, @Nullable BigDecimal otherOwed, @Nullable BigDecimal paidAhead) {
        BigDecimal due = monthly.multiply(
                BigDecimal.valueOf(months.stream().filter(Month::counts).count()));
        BigDecimal received = months.stream()
                .map(Month::received)
                .map(OpeningCalculation::orZero)
                .reduce(ZERO, BigDecimal::add);
        BigDecimal balance = due.add(orZero(otherOwed)).subtract(received).subtract(orZero(paidAhead));
        return switch (balance.signum()) {
            case 1 -> new Result(Kind.OWED, balance);
            case -1 -> new Result(Kind.PAID_AHEAD, balance.negate());
            default -> new Result(null, null);
        };
    }

    private static BigDecimal orZero(@Nullable BigDecimal amount) {
        return amount == null ? ZERO : amount;
    }
}
