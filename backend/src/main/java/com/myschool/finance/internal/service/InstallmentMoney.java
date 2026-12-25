package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.Held;
import com.myschool.finance.internal.domain.AllocationStore.NewLine;
import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.service.AccountRow.SchoolYear;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.MoneyPlanner.Means;
import com.myschool.finance.internal.service.MoneyPlanner.Plan;
import com.myschool.finance.internal.service.MoneyPlanner.Snapshot;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * The money on installments that change (F-105 AC-30, AC-33): {@link InstallmentPlanner} says the new amounts, {@link
 * MoneyPlanner} says which money leaves. Used by the operations of F-104 and by their previews. Call inside a
 * transaction.
 */
@Component
@RequiredArgsConstructor
class InstallmentMoney {

    static final String RELEASED = "INSTALLMENT_RELEASED";
    static final String CORRECTED = "INSTALLMENT_CORRECTED";

    private final AllocationStore allocations;
    private final InstallmentStore installments;
    private final MoneyReader reader;
    private final FeePlanViews planViews;
    private final Clock clock;

    /** The family before, and what the change makes of it. */
    record Change(Snapshot before, Plan plan) {}

    /** New amounts, null = cancelled. */
    static Map<UUID, @Nullable BigDecimal> amounts(Result result) {
        Map<UUID, @Nullable BigDecimal> amounts = new HashMap<>();
        result.repriced().forEach(row -> amounts.put(row.id(), row.amount()));
        result.cancelled().forEach(row -> amounts.put(row.id(), null));
        return amounts;
    }

    /**
     * Takes away what is on these installments beyond their new amount. The caller has locked the student and the plan
     * and writes the amounts. Order: installments, then means; the money of the family is not needed (design, "Locks
     * and concurrency").
     */
    void release(UUID establishmentId, Map<UUID, @Nullable BigDecimal> amounts, String reason) {
        if (amounts.isEmpty()) {
            return;
        }
        installments.lock(amounts.keySet());
        allocations.lockMeansOn(amounts.keySet());
        List<Held> held = allocations.heldBy(amounts.keySet());
        Plan plan = MoneyPlanner.reprice(
                new Snapshot(new FamilyMoney(planViews.today(), List.of(), List.of()), Map.of()),
                MoneyReader.means(held),
                amounts,
                List.of());
        if (plan.released().isEmpty()) {
            return;
        }
        Map<UUID, AllocationStore.Line> lines =
                held.stream().map(Held::line).collect(Collectors.toMap(AllocationStore.Line::id, Function.identity()));
        allocations.release(
                plan.released().stream().map(MoneyPlanner.Line::id).toList(),
                reason,
                clock.instant().truncatedTo(ChronoUnit.MICROS));
        List<NewLine> rests = new ArrayList<>();
        for (MoneyPlanner.Line rest : plan.added()) {
            AllocationStore.Line line = lines.get(rest.id());
            rests.add(new NewLine(
                    line.meansId(),
                    line.installmentId(),
                    rest.amount(),
                    line.creditUseId(),
                    line.id(),
                    line.studentId(),
                    line.feeNameFr(),
                    line.feeNameAr(),
                    line.periodKey(),
                    line.dueDate()));
        }
        allocations.insert(establishmentId, rests);
        allocations.touchPayments(plan.released().stream()
                .map(MoneyPlanner.Line::meansId)
                .distinct()
                .toList());
    }

    /** The same calculation for a family, nothing written. */
    Change preview(
            UUID establishmentId,
            UUID familyId,
            Map<UUID, @Nullable BigDecimal> amounts,
            Collection<Installment> created,
            AcademicYearRef year) {
        List<Means> means = MoneyReader.means(allocations.heldBy(amounts.keySet()));
        Snapshot before = reader.snapshot(establishmentId, familyId, means);
        SchoolYear schoolYear = new SchoolYear(year.id(), year.label(), planViews.closed(year));
        List<AccountRow> added = created.stream()
                .map(row -> new AccountRow(
                        new OwedInstallment(
                                UUID.randomUUID(),
                                row.studentId(),
                                row.academicYearId(),
                                row.feeId(),
                                FeeKind.OTHER,
                                0,
                                "",
                                null,
                                row.periodKey(),
                                row.startDate(),
                                row.dueDate(),
                                row.amount()),
                        "",
                        schoolYear,
                        Received.NOTHING))
                .toList();
        // a cancelled one that comes back is created again under its id: it was not in the balance
        return new Change(before, MoneyPlanner.reprice(before, means, amounts, added));
    }
}
