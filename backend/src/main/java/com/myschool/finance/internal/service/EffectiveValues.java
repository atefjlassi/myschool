package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.DiscountRule;
import com.myschool.finance.internal.domain.FeePrice;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

/**
 * Which price or discount applies in a month (F-104 AC-10): the latest one that starts in this month or
 * before; before the first one, nothing. Pure functions.
 */
final class EffectiveValues {

    private EffectiveValues() {}

    /** @param prices prices of one fee and one level */
    static Optional<FeePrice> price(List<FeePrice> prices, LocalDate month) {
        return prices.stream()
                .filter(price -> !price.getFromMonth().isAfter(month))
                .max(Comparator.comparing(FeePrice::getFromMonth));
    }

    static Optional<FeePrice> first(List<FeePrice> prices) {
        return prices.stream().min(Comparator.comparing(FeePrice::getFromMonth));
    }

    /** The set of rules of a plan that applies in {@code month}: all have the same first month. */
    static List<DiscountRule> rules(List<DiscountRule> rules, LocalDate month) {
        Optional<LocalDate> from = rules.stream()
                .map(DiscountRule::getFromMonth)
                .filter(start -> !start.isAfter(month))
                .max(Comparator.naturalOrder());
        return rules.stream()
                .filter(rule -> from.filter(rule.getFromMonth()::equals).isPresent())
                .toList();
    }
}
