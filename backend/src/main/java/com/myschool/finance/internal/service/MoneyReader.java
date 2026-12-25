package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.Held;
import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.Refund;
import com.myschool.finance.internal.domain.RefundLine;
import com.myschool.finance.internal.domain.RefundLineRepository;
import com.myschool.finance.internal.domain.RefundRepository;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.finance.internal.service.MoneyPlanner.Line;
import com.myschool.finance.internal.service.MoneyPlanner.Means;
import com.myschool.finance.internal.service.MoneyPlanner.Snapshot;
import com.myschool.finance.internal.service.MoneyPlanner.Taken;
import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Reads what {@link MoneyPlanner} needs (F-105). Call inside a transaction, again after the locks. */
@Component
@RequiredArgsConstructor
class MoneyReader {

    private final FamilyAccounts accounts;
    private final AllocationStore allocations;
    private final PaymentMeansRepository meansRepository;
    private final RefundLineRepository refundLines;
    private final RefundRepository refunds;

    /** The family that paid, and the installments of these means, also those of another family (AC-35). */
    Snapshot snapshot(UUID establishmentId, UUID familyId, Collection<Means> means) {
        Account account = accounts.load(establishmentId, List.of(familyId)).get(familyId);
        Map<UUID, AccountRow> rows = new HashMap<>(account.money().byId());
        List<UUID> others = means.stream()
                .flatMap(item -> Stream.concat(item.live().stream(), item.stopped().stream()))
                .map(Line::installmentId)
                .filter(Objects::nonNull)
                .filter(id -> !rows.containsKey(id))
                .distinct()
                .toList();
        accounts.rowsById(establishmentId, others).forEach(row -> rows.put(row.id(), row));
        return new Snapshot(account.money(), rows);
    }

    /** The means of a payment, in its order. */
    List<Means> means(Payment payment) {
        List<PaymentMeans> means = meansRepository.findByPaymentIdOrderByLineNoAsc(payment.getId());
        List<UUID> ids = means.stream().map(PaymentMeans::getId).toList();
        Map<UUID, PaymentMeans> byId = means.stream().collect(Collectors.toMap(PaymentMeans::getId, item -> item));
        Map<UUID, List<Line>> live = new HashMap<>();
        Map<UUID, List<Line>> stopped = new HashMap<>();
        for (AllocationStore.Line line : allocations.ofMeans(ids)) {
            if (line.live()) {
                live.computeIfAbsent(line.meansId(), id -> new java.util.ArrayList<>())
                        .add(line(line));
            } else if (stoppedBy(line, byId.get(line.meansId()))) {
                stopped.computeIfAbsent(line.meansId(), id -> new java.util.ArrayList<>())
                        .add(line(line));
            }
        }
        // a use of credit undone meanwhile does not come back (AC-26)
        Set<UUID> undone = allocations.undoneUses(stopped.values().stream()
                .flatMap(List::stream)
                .map(Line::creditUseId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet()));
        Map<UUID, Map<UUID, BigDecimal>> refunded = activeRefunds(ids);
        return means.stream()
                .map(item -> new Means(
                        item.getId(),
                        payment.getFamilyId(),
                        item.getMethod(),
                        item.getStatus(),
                        item.getMeansDate(),
                        payment.getRecordedAt(),
                        item.getLineNo(),
                        item.getAmount(),
                        refunded.getOrDefault(item.getId(), Map.of()),
                        live.getOrDefault(item.getId(), List.of()),
                        stopped.getOrDefault(item.getId(), List.of()).stream()
                                .filter(line -> line.creditUseId() == null || !undone.contains(line.creditUseId()))
                                .toList()))
                .toList();
    }

    /** Released by the last change of status of its means: not by an older one, already put back. */
    static boolean stoppedBy(AllocationStore.Line line, PaymentMeans means) {
        return (means.getStatus() == Status.REJECTED || means.getStatus() == Status.RETURNED)
                && ("MEANS_REJECTED".equals(line.releaseReason()) || "MEANS_RETURNED".equals(line.releaseReason()))
                && Objects.equals(line.releasedAt(), means.getStatusChangedAt());
    }

    /** The means a use of credit took from, with its live lines only. A means with a live line is live itself. */
    List<Means> meansOfUse(UUID establishmentId, UUID familyId, UUID creditUseId) {
        Map<UUID, List<Line>> lines = allocations.liveOfUse(creditUseId).stream()
                .map(MoneyReader::line)
                .collect(Collectors.groupingBy(Line::meansId));
        Map<UUID, Source> sources = allocations.sources(establishmentId, List.of(familyId)).stream()
                .collect(Collectors.toMap(Source::meansId, Function.identity()));
        return lines.entrySet().stream()
                .map(entry -> {
                    Source source = sources.get(entry.getKey());
                    return new Means(
                            source.meansId(),
                            familyId,
                            source.method(),
                            source.cashed() ? Status.CLEARED : Status.RECEIVED,
                            source.date(),
                            source.recordedAt(),
                            source.lineNo(),
                            source.free(),
                            Map.of(),
                            entry.getValue(),
                            List.of());
                })
                .toList();
    }

    /** The means with a live line on these installments, whoever paid, with these lines only. */
    static List<Means> means(List<Held> held) {
        return held.stream().collect(Collectors.groupingBy(item -> item.source().meansId())).values().stream()
                .map(items -> {
                    Source source = items.getFirst().source();
                    return new Means(
                            source.meansId(),
                            source.familyId(),
                            source.method(),
                            source.cashed() ? Status.CLEARED : Status.RECEIVED,
                            source.date(),
                            source.recordedAt(),
                            source.lineNo(),
                            source.free(),
                            Map.of(),
                            items.stream().map(item -> line(item.line())).toList(),
                            List.of());
                })
                .toList();
    }

    List<Taken> taken(UUID refundId) {
        return refundLines.findByRefundId(refundId).stream()
                .map(line -> new Taken(line.getPaymentMeansId(), line.getAmount()))
                .toList();
    }

    private Map<UUID, Map<UUID, BigDecimal>> activeRefunds(Collection<UUID> meansIds) {
        List<RefundLine> lines = refundLines.findByPaymentMeansIdIn(meansIds);
        Set<UUID> active = refunds
                .findAllById(
                        lines.stream().map(RefundLine::getRefundId).distinct().toList())
                .stream()
                .filter(refund -> refund.getCancelledAt() == null)
                .map(Refund::getId)
                .collect(Collectors.toSet());
        return lines.stream()
                .filter(line -> active.contains(line.getRefundId()))
                .collect(Collectors.groupingBy(
                        RefundLine::getPaymentMeansId,
                        Collectors.toMap(RefundLine::getRefundId, RefundLine::getAmount)));
    }

    private static Line line(AllocationStore.Line line) {
        return new Line(line.id(), line.meansId(), line.installmentId(), line.amount(), line.creditUseId());
    }
}
