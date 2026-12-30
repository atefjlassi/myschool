package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.finance.internal.service.SharingPlanner.Share;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * What a family owes to one establishment and the money it has there (F-105, "How amounts move"). Pure: nothing is
 * read or written here.
 *
 * @param rows installments of its children today, oldest due first
 * @param sources live means of the payments it made, oldest payment first
 */
record FamilyMoney(LocalDate today, List<AccountRow> rows, List<Source> sources) {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);

    /** "Covered" is not cashed yet: never in {@code paid} (AC-17). */
    record Balance(BigDecimal paid, BigDecimal covered, BigDecimal left, BigDecimal credit, BigDecimal refundable) {}

    /** A means and what it gives to installments: the means of a new payment, or a source of credit. */
    record Given(Method method, boolean cashed, Share share) {}

    FamilyMoney {
        rows = rows.stream().sorted(AccountRow.OLDEST_FIRST).toList();
        sources = List.copyOf(sources);
    }

    /** With something left, of every school year. */
    List<AccountRow> open() {
        return rows.stream().filter(row -> row.left().signum() > 0).toList();
    }

    /** AC-24: the free part of the live means. */
    List<Source> credits() {
        return sources.stream().filter(source -> source.free().signum() > 0).toList();
    }

    Map<UUID, AccountRow> byId() {
        return rows.stream().collect(Collectors.toMap(AccountRow::id, Function.identity()));
    }

    /** Today included. */
    BigDecimal dueToday() {
        return sum(rows.stream().filter(row -> !row.installment().dueDate().isAfter(today)), AccountRow::left);
    }

    /** F-105 AC-16, of every school year: due today is not late. */
    BigDecimal late() {
        return sum(rows.stream().filter(row -> row.installment().dueDate().isBefore(today)), AccountRow::left);
    }

    /** The current and later school years, and the ended ones where something is left. */
    Balance balance() {
        Set<UUID> owing = rows.stream()
                .filter(row -> row.left().signum() > 0)
                .map(row -> row.year().id())
                .collect(Collectors.toSet());
        Predicate<AccountRow> counted =
                row -> !row.year().ended() || owing.contains(row.year().id());
        List<AccountRow> shown = rows.stream().filter(counted).toList();
        return new Balance(
                sum(shown.stream(), AccountRow::paid),
                sum(shown.stream(), AccountRow::covered),
                sum(shown.stream(), AccountRow::left),
                sum(sources.stream(), Source::free),
                sum(sources.stream().filter(Source::cashed), Source::free));
    }

    /** The same family once these means of a new payment are recorded. */
    FamilyMoney with(List<Given> means) {
        Map<UUID, AccountRow> after = byId();
        List<Source> money = new ArrayList<>(sources);
        for (Given given : means) {
            for (Line line : given.share().lines()) {
                after.computeIfPresent(
                        line.installmentId(), (id, row) -> row.plus(given.method(), given.cashed(), line.amount()));
            }
            money.add(new Source(
                    null,
                    null,
                    given.method(),
                    given.cashed(),
                    null,
                    null,
                    0,
                    given.share().rest()));
        }
        return new FamilyMoney(today, List.copyOf(after.values()), money);
    }

    static <T> BigDecimal sum(Stream<T> items, Function<T, BigDecimal> amount) {
        return items.map(amount).reduce(ZERO, BigDecimal::add);
    }
}
