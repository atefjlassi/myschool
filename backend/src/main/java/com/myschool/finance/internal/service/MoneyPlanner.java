package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.service.SharingPlanner.Money;
import com.myschool.finance.internal.service.SharingPlanner.Share;
import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;

/**
 * Decides which money moves (F-105, "How amounts move", ADR-0019 point 7). Pure: the action and its preview call the
 * same method on the same data, so the preview cannot differ. The amount of a line never changes: a line is released,
 * or a new one is written.
 */
final class MoneyPlanner {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);

    /**
     * An amount of a means on an installment.
     *
     * @param id of a line to write: the released line whose rest it holds, or null
     */
    record Line(
            @Nullable UUID id,
            UUID meansId,
            @Nullable UUID installmentId,
            BigDecimal amount,
            @Nullable UUID creditUseId) {}

    /**
     * A means with everything that decides its money.
     *
     * @param status null for cash and transfers
     * @param refunds active refunds that took from it, with their amount
     * @param live its live lines
     * @param stopped the lines released by its last change of status, that a put back brings again
     */
    record Means(
            UUID id,
            UUID familyId,
            Method method,
            @Nullable Status status,
            @Nullable LocalDate date,
            Instant recordedAt,
            int lineNo,
            BigDecimal amount,
            Map<UUID, BigDecimal> refunds,
            List<Line> live,
            List<Line> stopped) {

        private Source source(boolean cashed, BigDecimal free) {
            return new Source(id, familyId, method, cashed, date, recordedAt, lineNo, free);
        }

        private boolean cashed() {
            return status != Status.RECEIVED;
        }

        private boolean dead() {
            return status == Status.REJECTED || status == Status.RETURNED;
        }
    }

    /**
     * What the plan starts from.
     *
     * @param rows every installment the action can touch: also one of another family, when its student moved (AC-35)
     */
    record Snapshot(FamilyMoney family, Map<UUID, AccountRow> rows) {}

    /** An amount taken from a means by a refund. */
    record Taken(UUID meansId, BigDecimal amount) {}

    /**
     * What to write, and the result.
     *
     * @param refusal problem code; then nothing changes
     * @param blockingRefunds to cancel first
     * @param lost amounts that leave an installment, by installment
     * @param gained amounts that come on an installment
     * @param rows as they are after
     * @param creditElsewhere credit that goes to another family, the one that paid (AC-35): not in {@code after}
     */
    record Plan(
            @Nullable String refusal,
            Set<UUID> blockingRefunds,
            List<Line> released,
            List<Line> added,
            List<Taken> taken,
            Map<UUID, BigDecimal> lost,
            Map<UUID, BigDecimal> gained,
            Map<UUID, AccountRow> rows,
            FamilyMoney after,
            BigDecimal creditElsewhere) {

        /** Every installment concerned: to lock before writing. */
        Set<UUID> installments() {
            Set<UUID> ids = new LinkedHashSet<>(lost.keySet());
            ids.addAll(gained.keySet());
            return ids;
        }
    }

    private MoneyPlanner() {}

    // ------------------------------------------------------------------------------------- cheques and traites

    /** AC-19: covered becomes paid; no line moves. */
    static Plan clear(Snapshot now, Means means) {
        if (means.status() != Status.RECEIVED) {
            return refused(now, ProblemCodes.CHEQUE_INVALID_STATUS);
        }
        return switched(now, means, true);
    }

    /** AC-20, AC-21: rejected or returned. */
    static Plan stop(Snapshot now, Means means) {
        return means.status() != Status.RECEIVED
                ? refused(now, ProblemCodes.CHEQUE_INVALID_STATUS)
                : stopAll(now, List.of(means));
    }

    /** AC-22: covers again what it covered, at most what is left now; the rest is credit. */
    static Plan putBack(Snapshot now, Means means) {
        if (means.status() == null || means.status() == Status.RECEIVED) {
            return refused(now, ProblemCodes.CHEQUE_INVALID_STATUS);
        }
        if (!means.refunds().isEmpty()) {
            return refused(now, ProblemCodes.CHEQUE_REFUNDED, means.refunds().keySet());
        }
        if (!means.dead()) {
            return switched(now, means, false);
        }
        Draft draft = new Draft(now);
        BigDecimal free = means.amount();
        for (Line line : means.stopped()) {
            AccountRow row = line.installmentId() == null ? null : draft.rows.get(line.installmentId());
            BigDecimal amount = row == null ? ZERO : row.left().max(ZERO).min(line.amount());
            if (amount.signum() > 0) {
                draft.add(new Line(null, means.id(), row.id(), amount, line.creditUseId()), means.method(), false);
                free = free.subtract(amount);
            }
        }
        draft.sources.put(means.id(), means.source(false, free));
        return draft.plan();
    }

    private static Plan switched(Snapshot now, Means means, boolean cashed) {
        Draft draft = new Draft(now);
        for (Line line : means.live()) {
            draft.move(
                    line.installmentId(), means.method(), !cashed, line.amount().negate());
            draft.move(line.installmentId(), means.method(), cashed, line.amount());
        }
        draft.sources.computeIfPresent(means.id(), (id, source) -> means.source(cashed, source.free()));
        return draft.plan();
    }

    // ------------------------------------------------------------------------------------- payment

    /** AC-38, AC-39: everything the payment paid, with its credit too. */
    static Plan cancel(Snapshot now, List<Means> means) {
        Set<UUID> refunds = means.stream()
                .flatMap(item -> item.refunds().keySet().stream())
                .collect(Collectors.toCollection(LinkedHashSet::new));
        return refunds.isEmpty() ? stopAll(now, means) : refused(now, ProblemCodes.PAYMENT_REFUNDED, refunds);
    }

    private static Plan stopAll(Snapshot now, List<Means> means) {
        Draft draft = new Draft(now);
        for (Means item : means) {
            item.live().forEach(line -> draft.release(line, item));
            draft.sources.remove(item.id());
        }
        return draft.plan();
    }

    // ------------------------------------------------------------------------------------- credit

    /** AC-25: cashed money first, then cheques and traites by date. {@code lines}: oldest due first. */
    static Plan useCredit(Snapshot now, List<SharingPlanner.Line> lines) {
        List<Source> credits = now.family().credits();
        BigDecimal credit = FamilyMoney.sum(credits.stream(), Source::free);
        if (SharingPlanner.total(lines).compareTo(credit) > 0) {
            return refused(now, ProblemCodes.CREDIT_USE_EXCEEDS_CREDIT);
        }
        List<Share> shares = SharingPlanner.split(
                credits.stream()
                        .map(source -> new Money(source.cashed(), source.date(), source.free()))
                        .toList(),
                lines);
        Draft draft = new Draft(now);
        for (int i = 0; i < credits.size(); i++) {
            Source source = credits.get(i);
            for (SharingPlanner.Line line : shares.get(i).lines()) {
                draft.add(
                        new Line(null, source.meansId(), line.installmentId(), line.amount(), null),
                        source.method(),
                        source.cashed());
                draft.free(source.meansId(), line.amount().negate());
            }
        }
        return draft.plan();
    }

    /**
     * AC-26.
     *
     * @param means those the use took from, with the live lines of this use only
     */
    static Plan undoUse(Snapshot now, List<Means> means) {
        if (means.stream().allMatch(item -> item.live().isEmpty())) {
            return refused(now, ProblemCodes.CREDIT_USE_UNDONE);
        }
        Draft draft = new Draft(now);
        for (Means item : means) {
            for (Line line : item.live()) {
                draft.release(line, item);
                draft.free(item.id(), line.amount());
            }
        }
        return draft.plan();
    }

    /** AC-27: only cashed money, oldest payment first. */
    static Plan refund(Snapshot now, BigDecimal amount) {
        if (amount.compareTo(now.family().balance().refundable()) > 0) {
            return refused(now, ProblemCodes.REFUND_EXCEEDS_CREDIT);
        }
        Draft draft = new Draft(now);
        BigDecimal rest = amount;
        for (Source source : now.family().credits()) {
            BigDecimal taken = source.cashed() ? rest.min(source.free()) : ZERO;
            if (taken.signum() > 0) {
                draft.taken.add(new Taken(source.meansId(), taken));
                draft.free(source.meansId(), taken.negate());
                rest = rest.subtract(taken);
            }
        }
        return draft.plan();
    }

    /** AC-39: the amount is credit again. A means under a refund cannot die, so it is still there. */
    static Plan cancelRefund(Snapshot now, List<Taken> taken) {
        Draft draft = new Draft(now);
        taken.forEach(item -> draft.free(item.meansId(), item.amount()));
        return draft.plan();
    }

    // ------------------------------------------------------------------------------------- installments that change

    /** Which money leaves first: cheques and traites with the latest date, then transfers, then cash. */
    private static final Comparator<Held> LEAVES_FIRST = Comparator.comparing((Held held) ->
                    held.means().method().hasStatus() ? 0 : held.means().method() == Method.TRANSFER ? 1 : 2)
            .thenComparing(
                    held -> held.means().date(),
                    Comparator.nullsLast(Comparator.<LocalDate>naturalOrder().reversed()))
            .thenComparing(held -> held.means().recordedAt(), Comparator.reverseOrder())
            .thenComparing(held -> held.means().lineNo(), Comparator.reverseOrder());

    private record Held(Means means, Line line) {}

    /**
     * "Release an installment, or correct it below what is paid" (AC-30, AC-33): each one gets its new amount, and what
     * is on it beyond that amount becomes credit of the family that paid (AC-35).
     *
     * @param means those with a live line on these installments, with these lines only
     * @param amounts the new amount by installment; null = cancelled
     * @param created installments that the same change adds
     */
    static Plan reprice(
            Snapshot now, List<Means> means, Map<UUID, @Nullable BigDecimal> amounts, List<AccountRow> created) {
        Map<UUID, List<Held>> held = means.stream()
                .flatMap(item -> item.live().stream().map(line -> new Held(item, line)))
                .sorted(LEAVES_FIRST)
                .collect(Collectors.groupingBy(item -> item.line().installmentId()));
        Draft draft = new Draft(now);
        amounts.forEach((id, amount) -> {
            List<Held> lines = held.getOrDefault(id, List.of());
            BigDecimal excess = FamilyMoney.sum(
                            lines.stream(), item -> item.line().amount())
                    .subtract(amount == null ? ZERO : amount);
            for (Held item : lines) {
                if (excess.signum() <= 0) {
                    break;
                }
                BigDecimal leaves = excess.min(item.line().amount());
                draft.takeAway(item.line(), item.means(), leaves);
                excess = excess.subtract(leaves);
            }
            draft.amount(id, amount);
        });
        draft.created.addAll(created);
        return draft.plan();
    }

    // ------------------------------------------------------------------------------------- draft

    static Plan refused(Snapshot now, String code) {
        return refused(now, code, Set.of());
    }

    private static Plan refused(Snapshot now, String code, Collection<UUID> refunds) {
        return new Plan(
                code,
                new LinkedHashSet<>(refunds),
                List.of(),
                List.of(),
                List.of(),
                Map.of(),
                Map.of(),
                now.rows(),
                now.family(),
                ZERO);
    }

    private static final class Draft {

        private final Snapshot now;
        private final Map<UUID, AccountRow> rows;
        private final Map<UUID, Source> sources = new LinkedHashMap<>();
        private final List<Line> released = new ArrayList<>();
        private final List<Line> added = new ArrayList<>();
        private final List<Taken> taken = new ArrayList<>();
        private final Map<UUID, BigDecimal> lost = new LinkedHashMap<>();
        private final Map<UUID, BigDecimal> gained = new LinkedHashMap<>();
        private final Set<UUID> cancelled = new HashSet<>();
        private final List<AccountRow> created = new ArrayList<>();
        private BigDecimal creditElsewhere = ZERO;

        private Draft(Snapshot now) {
            this.now = now;
            this.rows = new LinkedHashMap<>(now.rows());
            now.family().sources().forEach(source -> sources.put(source.meansId(), source));
        }

        private void release(Line line, Means means) {
            released.add(line);
            lost.merge(line.installmentId(), line.amount(), BigDecimal::add);
            move(
                    line.installmentId(),
                    means.method(),
                    means.cashed(),
                    line.amount().negate());
        }

        private void add(Line line, Method method, boolean cashed) {
            added.add(line);
            gained.merge(line.installmentId(), line.amount(), BigDecimal::add);
            move(line.installmentId(), method, cashed, line.amount());
        }

        /** A part of a line leaves: the line is released, a new one holds the rest. */
        private void takeAway(Line line, Means means, BigDecimal amount) {
            released.add(line);
            BigDecimal rest = line.amount().subtract(amount);
            if (rest.signum() > 0) {
                added.add(new Line(line.id(), line.meansId(), line.installmentId(), rest, line.creditUseId()));
            }
            move(line.installmentId(), means.method(), means.cashed(), amount.negate());
            if (sources.containsKey(means.id())) {
                free(means.id(), amount);
            } else {
                creditElsewhere = creditElsewhere.add(amount);
            }
        }

        private void amount(UUID installmentId, @Nullable BigDecimal amount) {
            if (amount == null) {
                rows.remove(installmentId);
                cancelled.add(installmentId);
            } else {
                rows.computeIfPresent(installmentId, (id, row) -> row.withAmount(amount));
            }
        }

        private void move(@Nullable UUID installmentId, Method method, boolean cashed, BigDecimal amount) {
            rows.computeIfPresent(installmentId, (id, row) -> row.plus(method, cashed, amount));
        }

        private void free(UUID meansId, BigDecimal more) {
            sources.computeIfPresent(
                    meansId, (id, source) -> source.withFree(source.free().add(more)));
        }

        private Plan plan() {
            return new Plan(
                    null,
                    Set.of(),
                    released,
                    added,
                    taken,
                    lost,
                    gained,
                    rows,
                    new FamilyMoney(
                            now.family().today(),
                            Stream.concat(
                                            now.family().rows().stream()
                                                    .filter(row -> !cancelled.contains(row.id()))
                                                    .map(row -> rows.getOrDefault(row.id(), row)),
                                            created.stream())
                                    .toList(),
                            List.copyOf(sources.values())),
                    creditElsewhere);
        }
    }
}
