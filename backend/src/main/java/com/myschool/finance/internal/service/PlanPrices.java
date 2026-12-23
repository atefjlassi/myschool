package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.DiscountRule;
import com.myschool.finance.internal.domain.DiscountRuleType;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePrice;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * A fee plan read once, and the only place where an amount is calculated (F-104 rules 1 and 6): price of the level
 * in the month, then the discount, per installment, rounded to the millime.
 */
record PlanPrices(
        FeePlan plan,
        AcademicYearRef year,
        List<Fee> fees,
        Map<UUID, List<FeePeriod>> periods,
        Map<UUID, Map<UUID, List<FeePrice>>> prices,
        List<DiscountRule> rules) {

    static final int MONEY_SCALE = 3;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final int LAST_RANK = 4;

    /** @param rate null when the discount is an amount, or when there is none */
    record Amount(
            BigDecimal list,
            @Nullable DiscountType type,
            @Nullable BigDecimal rate,
            BigDecimal discount,
            BigDecimal net) {}

    List<FeePeriod> periodsOf(Fee fee) {
        return periods.getOrDefault(fee.getId(), List.of());
    }

    /** Charged to every student of a level with a price; a service needs a subscription. */
    List<Fee> automaticFees() {
        return fees.stream().filter(fee -> fee.getKind() != FeeKind.SERVICE).toList();
    }

    /** AC-6, AC-15: a level without any tuition price cannot be charged. */
    boolean hasTuition(UUID offeredLevelId) {
        return fees.stream()
                .filter(fee -> fee.getKind() == FeeKind.TUITION && fee.getStoppedFrom() == null)
                .anyMatch(fee -> !pricesOf(fee, offeredLevelId).isEmpty());
    }

    /** AC-20: a subscription to this service would be charged at this level from {@code month}. */
    boolean hasPrice(UUID schoolServiceId, UUID offeredLevelId, LocalDate month) {
        return fees.stream()
                .filter(fee -> schoolServiceId.equals(fee.getSchoolServiceId()))
                .filter(fee ->
                        fee.getStoppedFrom() == null || fee.getStoppedFrom().isAfter(month))
                .anyMatch(fee -> !pricesOf(fee, offeredLevelId).isEmpty());
    }

    /** The fee has a price for this level on that day; an undated fee charged once, on any day. */
    boolean priced(Fee fee, FeePeriod period, UUID offeredLevelId, LocalDate when) {
        List<FeePrice> history = pricesOf(fee, offeredLevelId);
        return undated(fee, period)
                ? !history.isEmpty()
                : EffectiveValues.price(history, month(when)).isPresent();
    }

    /** Charged once, on arrival: no date in the plan. */
    static boolean undated(Fee fee, FeePeriod period) {
        return fee.getRhythm() == FeeRhythm.ONCE && period.getDueDate() == null;
    }

    /** An undated fee is not owed before its first price starts. */
    LocalDate notBeforeItsPrice(Fee fee, FeePeriod period, UUID offeredLevelId, LocalDate day) {
        return undated(fee, period)
                ? EffectiveValues.first(pricesOf(fee, offeredLevelId))
                        .map(FeePrice::getFromMonth)
                        .filter(start -> start.isAfter(day))
                        .orElse(day)
                : day;
    }

    /** A date before the school year counts for its first month. */
    private LocalDate month(LocalDate day) {
        LocalDate month = day.withDayOfMonth(1);
        LocalDate first = year.startDate().withDayOfMonth(1);
        return month.isBefore(first) ? first : month;
    }

    /**
     * Empty = the fee is not for this level, or not yet. {@code when} chooses the price and the discount. One discount at most:
     * the individual one, else the better of sibling and staff (AC-29).
     */
    Optional<Amount> amount(Fee fee, UUID offeredLevelId, LocalDate when, Rights rights) {
        LocalDate month = month(when);
        FeePrice price =
                EffectiveValues.price(pricesOf(fee, offeredLevelId), month).orElse(null);
        if (price == null) {
            return Optional.empty();
        }
        BigDecimal list = price.getAmount().setScale(MONEY_SCALE, RoundingMode.HALF_UP);
        Optional<Amount> individual = rights.discounts().stream()
                .filter(discount -> discount.getType() == DiscountType.INDIVIDUAL
                        && fee.getId().equals(discount.getFeeId())
                        && discount.covers(month))
                .findFirst()
                .map(discount -> net(list, DiscountType.INDIVIDUAL, discount.getRate(), discount.getAmount()));
        if (individual.isPresent()) {
            return individual;
        }
        Amount sibling = automatic(fee, DiscountType.SIBLING, list, month, rights);
        Amount staff = automatic(fee, DiscountType.STAFF, list, month, rights);
        return Optional.of(staff.discount().compareTo(sibling.discount()) > 0 ? staff : sibling);
    }

    private Amount automatic(Fee fee, DiscountType type, BigDecimal list, LocalDate month, Rights rights) {
        return Optional.of(rights)
                .filter(r -> r.has(type, month))
                .flatMap(r -> rule(type, r.siblingRank(), month))
                .filter(rule -> rule.getFeeIds().contains(fee.getId()))
                .map(rule -> net(list, type, rule.getRate(), rule.getAmount()))
                .orElseGet(() -> net(list, type, BigDecimal.ZERO, null));
    }

    private static Amount net(
            BigDecimal list, DiscountType type, @Nullable BigDecimal rate, @Nullable BigDecimal amount) {
        BigDecimal discount = discount(list, rate, amount);
        return discount.signum() == 0
                ? new Amount(list, null, null, discount, list)
                : new Amount(list, type, rate, discount, list.subtract(discount));
    }

    /** The automatic discount of the plan in a month; empty = nothing. */
    Optional<DiscountRule> rule(DiscountType type, int siblingRank, LocalDate month) {
        return EffectiveValues.rules(rules, month).stream()
                .filter(rule -> matches(rule, type, siblingRank))
                .findFirst();
    }

    /** True when this automatic discount lowers an amount in {@code month} or later. */
    boolean gives(DiscountType type, int siblingRank, LocalDate month) {
        return rule(type, siblingRank, month).isPresent()
                || rules.stream()
                        .anyMatch(rule -> rule.getFromMonth().isAfter(month) && matches(rule, type, siblingRank));
    }

    private static boolean matches(DiscountRule rule, DiscountType type, int siblingRank) {
        boolean kind = type == DiscountType.STAFF
                ? rule.getType() == DiscountRuleType.STAFF
                : type == DiscountType.SIBLING
                        && siblingRank > 1
                        && rule.getType() == DiscountRuleType.SIBLING
                        && rule.getChildRank() == Math.min(siblingRank, LAST_RANK);
        return kind
                && !rule.getFeeIds().isEmpty()
                && (rule.getRate() == null ? rule.getAmount() : rule.getRate()).signum() > 0;
    }

    /** Never more than the price (AC-29). */
    static BigDecimal discount(BigDecimal list, @Nullable BigDecimal rate, @Nullable BigDecimal amount) {
        BigDecimal value =
                rate == null ? amount : list.multiply(rate).divide(HUNDRED, MONEY_SCALE, RoundingMode.HALF_UP);
        return value.min(list).setScale(MONEY_SCALE, RoundingMode.HALF_UP);
    }

    private List<FeePrice> pricesOf(Fee fee, UUID offeredLevelId) {
        return prices.getOrDefault(fee.getId(), Map.of()).getOrDefault(offeredLevelId, List.of());
    }

    // ------------------------------------------------------------------------------------- periods

    /** The day that says in which month a period counts: its middle (design, Periods); the due date for "once". */
    static LocalDate middle(FeePeriod period, FeeRhythm rhythm) {
        if (rhythm == FeeRhythm.ONCE) {
            return period.getDueDate() == null ? period.getStartDate() : period.getDueDate();
        }
        return period.getStartDate().plusDays(ChronoUnit.DAYS.between(period.getStartDate(), period.getEndDate()) / 2);
    }

    /** AC-5, AC-11: neither before the billing start nor after the fee was stopped. */
    boolean billed(Fee fee, FeePeriod period) {
        LocalDate middle = middle(period, fee.getRhythm());
        return !middle.isBefore(plan.getBillingStartMonth())
                && (fee.getStoppedFrom() == null || middle.isBefore(fee.getStoppedFrom()));
    }

    /** Billing starts with the school year: nothing belongs to an opening balance. */
    boolean billedFromTheStart() {
        return !plan.getBillingStartMonth().isAfter(year.startDate().withDayOfMonth(1));
    }
}
