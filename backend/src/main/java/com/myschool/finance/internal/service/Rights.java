package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.Subscription;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * What changes the amounts of one student beside their level (F-104): discounts and subscriptions.
 *
 * @param siblingRank fixed when the fees are created (AC-26); 1 = no sibling discount
 */
record Rights(int siblingRank, List<StudentDiscount> discounts, List<Subscription> subscriptions) {

    boolean has(DiscountType type, LocalDate month) {
        return discounts.stream().anyMatch(discount -> discount.getType() == type && discount.covers(month));
    }

    boolean subscribed(UUID schoolServiceId, LocalDate from, LocalDate to) {
        return subscriptions.stream()
                .anyMatch(item -> item.getSchoolServiceId().equals(schoolServiceId) && item.overlaps(from, to));
    }

    Rights with(StudentDiscount added) {
        return new Rights(siblingRank, plus(discounts, added), subscriptions);
    }

    Rights with(Subscription added) {
        return new Rights(siblingRank, discounts, plus(subscriptions, added));
    }

    Rights without(StudentDiscount removed) {
        return new Rights(siblingRank, minus(discounts, removed), subscriptions);
    }

    Rights without(Subscription removed) {
        return new Rights(siblingRank, discounts, minus(subscriptions, removed));
    }

    private static <T> List<T> plus(List<T> items, T added) {
        return Stream.concat(items.stream(), Stream.of(added)).toList();
    }

    private static <T> List<T> minus(List<T> items, T removed) {
        return items.stream().filter(item -> item != removed).toList();
    }
}
