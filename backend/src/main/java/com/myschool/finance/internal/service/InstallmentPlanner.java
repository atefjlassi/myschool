package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.CancelReason;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.service.PlanPrices.Amount;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * Decides which installments of one student are created, repriced or cancelled (F-104 design, "How amounts
 * change"). Pure: the same result serves the preview and the change. Four filters protect what exists: only the
 * periods of the change, not corrected by hand, not paid, and already due only for OWNER and DIRECTOR.
 */
final class InstallmentPlanner {

    /**
     * The student in the year.
     *
     * @param chargedFrom first day charged
     * @param endedOn last day, null = running
     */
    record Subject(
            UUID studentId,
            UUID establishmentId,
            UUID offeredLevelId,
            Rights rights,
            LocalDate chargedFrom,
            @Nullable LocalDate endedOn) {}

    /** What happened. {@code month} values are first days of a month. */
    sealed interface Change {

        /**
         * Enrolled or back.
         *
         * @param from first day; periods that end before it are not touched
         * @param leftOn last day in the establishment the student moved from: the periods begun by then are due
         *     there (AC-35); null = did not move
         * @param newcomer false: already there before the plan was activated (once fees of the past are skipped)
         */
        record Arrival(LocalDate from, @Nullable LocalDate leftOn, boolean registration, boolean newcomer)
                implements Change {}

        /**
         * What the student did not owe at the previous level for another reason than its price (moved, opening
         * balance, first month) stays so.
         *
         * @param month first month at the new prices; null = periods that start on or after {@code from}
         * @param everything the level of the first day was replaced: it never counted
         */
        record NewLevel(
                UUID previousLevelId,
                LocalDate from,
                @Nullable LocalDate month,
                boolean everything,
                Set<UUID> onceFeeIds)
                implements Change {}

        record Departure(LocalDate lastDay) implements Change {}

        record FirstMonth() implements Change {}

        /**
         * Prices, discounts, a new or a stopped fee; null {@code feeIds} = all.
         *
         * @param newPrices levels that get a price where the fee had none: the month their price started before,
         *     {@link LocalDate#MAX} = never. Only they are charged something new (AC-11, AC-15).
         */
        record PlanChange(LocalDate month, @Nullable Set<UUID> feeIds, Map<UUID, LocalDate> newPrices)
                implements Change {}

        /** Discounts of the student from a month: only what is charged already gets another amount. */
        record Discounts(LocalDate month, @Nullable Set<UUID> feeIds) implements Change {}

        /** A subscription added, ended or removed: the days concerned; null {@code to} = until the end. */
        record Subscribed(
                UUID schoolServiceId,
                LocalDate from,
                @Nullable LocalDate to) implements Change {}

        /** Decided in "to verify": these installments are cancelled, or get the price they should have. */
        record Decision(Set<UUID> installmentIds, boolean cancel) implements Change {}
    }

    /**
     * An installment with money on it that the change would touch (F-105 AC-28).
     *
     * @param after the row with the amount it would have, or cancelled
     */
    record Paid(Installment row, Installment after) {}

    /**
     * What to write, and what was left alone on purpose.
     *
     * @param paid left alone unless {@link #releasing()}
     * @param released ids whose money beyond the new amount becomes credit
     */
    record Result(
            List<Installment> created,
            List<Installment> repriced,
            List<Installment> cancelled,
            BigDecimal before,
            BigDecimal after,
            int correctedKept,
            List<Paid> paid,
            Set<UUID> released,
            List<Installment> stillDue) {

        int paidKept() {
            return paid.size();
        }

        /** AC-30 "release": the paid ones change like the others. */
        Result releasing() {
            List<Installment> nowRepriced = new ArrayList<>(repriced);
            List<Installment> nowCancelled = new ArrayList<>(cancelled);
            BigDecimal total = after;
            for (Paid item : paid) {
                Installment changed = item.after();
                (changed.active() ? nowRepriced : nowCancelled).add(changed);
                total = total.subtract(item.row().amount());
                total = changed.active() ? total.add(changed.amount()) : total;
            }
            return new Result(
                    created,
                    nowRepriced,
                    nowCancelled,
                    before,
                    total,
                    correctedKept,
                    List.of(),
                    paid.stream().map(item -> item.row().id()).collect(Collectors.toSet()),
                    stillDue);
        }

        /** Rule 4: already due, kept because of the role of the caller. */
        int dueKept() {
            return stillDue.size();
        }

        boolean changesNothing() {
            return created.isEmpty() && repriced.isEmpty() && cancelled.isEmpty();
        }

        BigDecimal cancelledTotal() {
            return sum(cancelled);
        }
    }

    private final PlanPrices prices;
    private final LocalDate today;
    private final boolean mayLowerDue;
    private final Set<UUID> paid;

    /** @param paid ids of installments with a payment (F-105) */
    InstallmentPlanner(PlanPrices prices, LocalDate today, boolean mayLowerDue, Set<UUID> paid) {
        this.prices = prices;
        this.today = today;
        this.mayLowerDue = mayLowerDue;
        this.paid = paid;
    }

    static BigDecimal total(List<Installment> installments) {
        return installments.stream()
                .filter(Installment::active)
                .map(Installment::amount)
                .reduce(BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE), BigDecimal::add);
    }

    Result plan(Subject subject, List<Installment> existing, Change change) {
        record PeriodId(UUID feeId, String key) {}
        Map<PeriodId, Installment> rows = existing.stream()
                .collect(Collectors.toMap(row -> new PeriodId(row.feeId(), row.periodKey()), Function.identity()));
        List<Installment> created = new ArrayList<>();
        List<Installment> repriced = new ArrayList<>();
        List<Installment> cancelled = new ArrayList<>();
        List<Installment> stillDue = new ArrayList<>();
        List<Paid> kept = new ArrayList<>();
        int correctedKept = 0;
        BigDecimal delta = BigDecimal.ZERO;
        for (Fee fee : prices.fees()) {
            for (FeePeriod period : prices.periodsOf(fee)) {
                Installment row = rows.get(new PeriodId(fee.getId(), period.getPeriodKey()));
                if (!covers(change, fee, period, row)) {
                    continue;
                }
                Optional<Installment> wanted = wanted(subject, fee, period, row, change);
                if (row == null || !row.active()) {
                    if (wanted.isPresent()
                            && (row == null ? creates(change, fee, period, subject) : comesBack(row, change))) {
                        created.add(wanted.get());
                        delta = delta.add(wanted.get().amount());
                    }
                    continue;
                }
                if (wanted.isPresent()
                        ? row.samePrice(wanted.get()) || !reprices(change, fee, period)
                        : !cancels(change, subject, fee, period, row)) {
                    continue;
                }
                BigDecimal amount = wanted.map(Installment::amount).orElse(BigDecimal.ZERO);
                Installment after = wanted.map(row::repriced).orElseGet(() -> row.cancelled(reason(change, fee)));
                if (row.corrected() && !takesCorrected(change)) {
                    correctedKept++;
                } else if (paid.contains(row.id())) {
                    kept.add(new Paid(row, after));
                } else if (!mayLowerDue
                        && !row.dueDate().isAfter(today)
                        && (wanted.isEmpty() || amount.compareTo(row.amount()) < 0)) {
                    stillDue.add(row);
                } else {
                    (after.active() ? repriced : cancelled).add(after);
                    delta = delta.add(amount).subtract(row.amount());
                }
            }
        }
        BigDecimal before = total(existing);
        // cancelled rows keep their amount: totals of `cancelled` say what goes away
        return new Result(
                created, repriced, cancelled, before, before.add(delta), correctedKept, kept, Set.of(), stillDue);
    }

    /** Which of these installments the change is about, even if it leaves them as they are. */
    Set<UUID> covered(List<Installment> existing, Change change) {
        Set<UUID> ids = new HashSet<>();
        for (Installment row : existing) {
            prices.fees().stream()
                    .filter(fee -> row.active() && fee.getId().equals(row.feeId()))
                    .forEach(fee -> prices.periodsOf(fee).stream()
                            .filter(period ->
                                    period.getPeriodKey().equals(row.periodKey()) && covers(change, fee, period, row))
                            .forEach(period -> ids.add(row.id())));
        }
        return ids;
    }

    /** Sum of rows about to be cancelled ({@link #total} only counts active ones). */
    static BigDecimal sum(List<Installment> rows) {
        return rows.stream()
                .map(Installment::amount)
                .reduce(BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE), BigDecimal::add);
    }

    // ------------------------------------------------------------------------------------- rules

    /** Filter 1: is this period part of the change? */
    private boolean covers(Change change, Fee fee, FeePeriod period, @Nullable Installment row) {
        boolean once = fee.getRhythm() == FeeRhythm.ONCE;
        return switch (change) {
            case Change.Arrival arrival ->
                once
                        ? arrival.registration() || fee.getKind() != FeeKind.REGISTRATION
                        : !period.getEndDate().isBefore(arrival.from())
                                && (arrival.leftOn() == null
                                        || period.getStartDate().isAfter(arrival.leftOn()));
            case Change.NewLevel level ->
                level.everything()
                        || (once
                                ? level.onceFeeIds().contains(fee.getId())
                                : level.month() != null
                                        ? !PlanPrices.middle(period, fee.getRhythm())
                                                .isBefore(level.month())
                                        : !period.getStartDate().isBefore(level.from()));
            case Change.Departure departure -> startOf(period, row).isAfter(departure.lastDay());
            case Change.FirstMonth ignored -> !once;
            case Change.PlanChange plan ->
                (plan.feeIds() == null || plan.feeIds().contains(fee.getId()))
                        // not charged yet and without a date: owed from the month of its price
                        && (row == null && PlanPrices.undated(fee, period)
                                || !when(fee, period, row).isBefore(plan.month()));
            case Change.Discounts discounts ->
                row != null
                        && row.active()
                        && (discounts.feeIds() == null || discounts.feeIds().contains(fee.getId()))
                        && !when(fee, period, row).isBefore(discounts.month());
            case Change.Subscribed service ->
                service.schoolServiceId().equals(fee.getSchoolServiceId())
                        && !period.getEndDate().isBefore(service.from())
                        && (service.to() == null || !period.getStartDate().isAfter(service.to()));
            case Change.Decision decision ->
                row != null && decision.installmentIds().contains(row.id());
        };
    }

    /** The installment as it should be, or empty when the student does not owe this period. */
    private Optional<Installment> wanted(
            Subject subject, Fee fee, FeePeriod period, @Nullable Installment row, Change change) {
        if (change instanceof Change.Decision decision && decision.cancel()
                || subject.endedOn() != null && startOf(period, row).isAfter(subject.endedOn())
                || !owed(subject, fee, period, row, change)) {
            return Optional.empty();
        }
        UUID level = (change instanceof Change.PlanChange || change instanceof Change.Discounts)
                        && row != null
                        && row.active()
                ? row.offeredLevelId()
                : subject.offeredLevelId();
        LocalDate due = row != null && row.active()
                ? row.dueDate()
                : prices.notBeforeItsPrice(fee, period, level, dueDate(subject, fee, period, change));
        LocalDate when = fee.getRhythm() == FeeRhythm.ONCE
                ? prices.notBeforeItsPrice(fee, period, level, due)
                : PlanPrices.middle(period, fee.getRhythm());
        return prices.amount(fee, level, when, subject.rights())
                .map(amount -> installment(subject, fee, period, level, due, amount));
    }

    private boolean owed(Subject subject, Fee fee, FeePeriod period, @Nullable Installment row, Change change) {
        if (unsubscribed(subject, fee, period)) {
            return false;
        }
        if (fee.getRhythm() != FeeRhythm.ONCE) {
            return prices.billed(fee, period) && !period.getEndDate().isBefore(subject.chargedFrom());
        }
        LocalDate due = period.getDueDate();
        if (stopped(fee, period, row)) {
            return false;
        }
        if (row != null && row.active() || !(change instanceof Change.Arrival arrival) || arrival.newcomer()) {
            return true;
        }
        // already there when billing starts in the middle of the year: the past is an opening balance (AC-5)
        return due == null
                ? prices.billedFromTheStart()
                : !due.isBefore(prices.plan().getBillingStartMonth());
    }

    private static boolean unsubscribed(Subject subject, Fee fee, FeePeriod period) {
        return fee.getKind() == FeeKind.SERVICE
                && !subject.rights().subscribed(fee.getSchoolServiceId(), period.getStartDate(), period.getEndDate());
    }

    private boolean stopped(Fee fee, FeePeriod period, @Nullable Installment row) {
        return fee.getStoppedFrom() != null && !when(fee, period, row).isBefore(fee.getStoppedFrom());
    }

    /**
     * A period without any installment: was it left out only because it had no price? A change of price or level
     * charges nobody who was spared for another reason, like a moved student (AC-35).
     */
    private boolean creates(Change change, Fee fee, FeePeriod period, Subject subject) {
        LocalDate when = when(fee, period, null);
        return switch (change) {
            case Change.PlanChange plan -> {
                LocalDate before = plan.newPrices().get(subject.offeredLevelId());
                yield before != null && when.isBefore(before);
            }
            case Change.NewLevel level ->
                level.onceFeeIds().contains(fee.getId()) || !prices.priced(fee, period, level.previousLevelId(), when);
            default -> true;
        };
    }

    /** The student does not owe this period any more: does this change say so? */
    private boolean cancels(Change change, Subject subject, Fee fee, FeePeriod period, @Nullable Installment row) {
        return switch (change) {
            case Change.Departure ignored -> true;
            case Change.Subscribed ignored -> true;
            case Change.Decision ignored -> true;
            case Change.Discounts ignored -> false;
            case Change.FirstMonth ignored -> period.getEndDate().isBefore(subject.chargedFrom());
            case Change.PlanChange ignored -> stopped(fee, period, row);
            // a service that ended but stays due is decided in "to verify"
            case Change.Arrival ignored -> !unsubscribed(subject, fee, period);
            case Change.NewLevel ignored -> !unsubscribed(subject, fee, period);
        };
    }

    /** The student or the service is gone: a typed amount goes too. */
    private static boolean takesCorrected(Change change) {
        return change instanceof Change.Departure
                || change instanceof Change.Subscribed
                || change instanceof Change.Decision decision && decision.cancel();
    }

    /** A cancelled period comes back with the student, or with a price; not by a change of price after a departure. */
    private static boolean comesBack(Installment row, Change change) {
        return change instanceof Change.Arrival
                || change instanceof Change.Subscribed
                || change instanceof Change.FirstMonth && row.cancelReason() == CancelReason.FIRST_MONTH
                || row.cancelReason() == CancelReason.NO_PRICE
                || row.cancelReason() == CancelReason.FEE_STOPPED;
    }

    /** On arrival, a period still due from before is not charged again nor changed (AC-38). */
    private static boolean reprices(Change change, Fee fee, FeePeriod period) {
        return switch (change) {
            case Change.Arrival arrival ->
                fee.getRhythm() != FeeRhythm.ONCE && !period.getStartDate().isBefore(arrival.from());
            case Change.FirstMonth ignored -> false;
            case Change.Subscribed ignored -> false;
            default -> true;
        };
    }

    private static CancelReason reason(Change change, Fee fee) {
        return switch (change) {
            case Change.Departure ignored -> CancelReason.DEPARTURE;
            case Change.FirstMonth ignored -> CancelReason.FIRST_MONTH;
            case Change.Subscribed ignored -> CancelReason.SUBSCRIPTION_ENDED;
            case Change.Decision ignored -> CancelReason.REVIEW;
            default -> fee.getStoppedFrom() == null ? CancelReason.NO_PRICE : CancelReason.FEE_STOPPED;
        };
    }

    /** Rule 3: the date of the plan, or the day it is created if that is later. */
    private LocalDate dueDate(Subject subject, Fee fee, FeePeriod period, Change change) {
        LocalDate planned = period.getDueDate() == null ? subject.chargedFrom() : period.getDueDate();
        LocalDate earliest =
                change instanceof Change.Arrival arrival && arrival.from().isAfter(today) ? arrival.from() : today;
        if (fee.getKind() == FeeKind.SERVICE) {
            // not before the service starts
            LocalDate start = subject.rights().subscriptions().stream()
                    .filter(item -> item.getSchoolServiceId().equals(fee.getSchoolServiceId())
                            && item.overlaps(period.getStartDate(), period.getEndDate()))
                    .map(Subscription::getFromMonth)
                    .min(Comparator.naturalOrder())
                    .orElse(earliest);
            earliest = start.isAfter(earliest) ? start : earliest;
        }
        return planned.isAfter(earliest) ? planned : earliest;
    }

    private static LocalDate startOf(FeePeriod period, @Nullable Installment row) {
        return row == null ? period.getStartDate() : row.startDate();
    }

    /** The day that chooses the month of a price. */
    private LocalDate when(Fee fee, FeePeriod period, @Nullable Installment row) {
        if (fee.getRhythm() == FeeRhythm.ONCE) {
            return row != null ? row.dueDate() : period.getDueDate() == null ? today : period.getDueDate();
        }
        return PlanPrices.middle(period, fee.getRhythm());
    }

    private Installment installment(
            Subject subject, Fee fee, FeePeriod period, UUID level, LocalDate due, Amount amount) {
        return new Installment(
                null,
                0,
                subject.studentId(),
                subject.establishmentId(),
                prices.year().id(),
                fee.getId(),
                level,
                period.getPeriodKey(),
                period.getStartDate(),
                period.getEndDate(),
                due,
                amount.list(),
                amount.type(),
                amount.rate(),
                amount.discount(),
                amount.net(),
                false,
                null);
    }
}
