package com.myschool.finance.internal.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;

/**
 * Shares money between installments (F-105 AC-7, AC-9). Pure: the proposal, the record of a payment and the use of
 * credit call it on the same data, so they cannot differ.
 */
final class SharingPlanner {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);

    /** An amount on an installment. */
    record Line(UUID installmentId, BigDecimal amount) {}

    /**
     * Money to share.
     *
     * @param cashed cash, a transfer, or a cheque already cleared: used first, in the order given
     * @param date of a cheque or a traite: the earliest first, without a date last
     */
    record Money(boolean cashed, @Nullable LocalDate date, BigDecimal amount) {}

    /** What one {@link Money} pays, and what is left of it: credit. */
    record Share(List<Line> lines, BigDecimal rest) {}

    private static final Comparator<Money> USED_FIRST = Comparator.comparing((Money money) -> !money.cashed())
            .thenComparing(
                    money -> money.cashed() ? null : money.date(), Comparator.nullsLast(Comparator.naturalOrder()));

    private SharingPlanner() {}

    /** AC-7: fills the installments one by one. {@code oldestFirst}: see {@link AccountRow#OLDEST_FIRST}. */
    static List<Line> propose(List<AccountRow> oldestFirst, BigDecimal total) {
        List<Line> lines = new ArrayList<>();
        BigDecimal rest = total;
        for (AccountRow row : oldestFirst) {
            BigDecimal amount = rest.min(row.left());
            if (amount.signum() > 0) {
                lines.add(new Line(row.id(), amount));
                rest = rest.subtract(amount);
            }
        }
        return lines;
    }

    /**
     * AC-9: cash and transfers first, then cheques and traites by date.
     *
     * @param lines in the order of the proposal; not more than the money in total
     * @return one share for each {@code money}, in the order given
     */
    static List<Share> split(List<Money> money, List<Line> lines) {
        List<List<Line>> shares = new ArrayList<>();
        List<BigDecimal> rests = new ArrayList<>();
        for (Money item : money) {
            shares.add(new ArrayList<>());
            rests.add(item.amount());
        }
        List<Integer> order = IntStream.range(0, money.size())
                .boxed()
                .sorted(Comparator.comparing(money::get, USED_FIRST))
                .toList();
        int next = 0;
        for (Line line : lines) {
            BigDecimal wanted = line.amount();
            while (wanted.signum() > 0) {
                if (next == order.size()) {
                    throw new IllegalArgumentException("More is shared than given");
                }
                int index = order.get(next);
                BigDecimal amount = wanted.min(rests.get(index));
                if (amount.signum() > 0) {
                    shares.get(index).add(new Line(line.installmentId(), amount));
                    rests.set(index, rests.get(index).subtract(amount));
                    wanted = wanted.subtract(amount);
                }
                if (rests.get(index).signum() == 0) {
                    next++;
                }
            }
        }
        return IntStream.range(0, money.size())
                .mapToObj(i -> new Share(List.copyOf(shares.get(i)), rests.get(i)))
                .toList();
    }

    static BigDecimal total(List<Line> lines) {
        return lines.stream().map(Line::amount).reduce(ZERO, BigDecimal::add);
    }
}
