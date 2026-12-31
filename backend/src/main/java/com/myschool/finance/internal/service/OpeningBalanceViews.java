package com.myschool.finance.internal.service;

import com.myschool.api.model.InstallmentLabel;
import com.myschool.api.model.MoneyPerson;
import com.myschool.api.model.OpeningBalance;
import com.myschool.api.model.OpeningBalanceEffect;
import com.myschool.api.model.OpeningBalanceKind;
import com.myschool.api.model.StudentOpeningBalance;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.OpeningBalanceStore;
import com.myschool.finance.internal.domain.OpeningBalanceStore.Balance;
import com.myschool.finance.internal.domain.OpeningBalances.Kind;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.student.FamilyChild;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Builds the API views of opening balances (F-110). Call inside a transaction. */
@Component
@RequiredArgsConstructor
class OpeningBalanceViews {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);

    private final OpeningBalanceStore store;
    private final AllocationStore allocations;
    private final FamilyAccounts accounts;
    private final AccountViews accountViews;
    private final StudentApi studentApi;
    private final FeePlanViews planViews;

    static OpeningBalanceKind kind(@Nullable Kind kind) {
        return kind == null ? null : OpeningBalanceKind.fromValue(kind.name());
    }

    static @Nullable OpeningBalance balance(@Nullable Balance balance, Function<UUID, MoneyPerson> people) {
        return balance == null || balance.kind() == null
                ? null
                : new OpeningBalance()
                        .kind(kind(balance.kind()))
                        .amount(FeePlanViews.money(balance.amount()))
                        .recordedAt(PaymentViews.offset(balance.changedAt()))
                        .recordedBy(people.apply(balance.changedBy()));
    }

    /** Names of those who made the last change. */
    Function<UUID, MoneyPerson> people(Collection<Balance> balances) {
        return accountViews.people(balances.stream().map(Balance::changedBy).collect(Collectors.toList()));
    }

    /** What these balances give today, by student (AC-10); removed ones are missing. */
    Map<UUID, OpeningBalanceEffect> effects(UUID establishmentId, Collection<Balance> balances) {
        List<Balance> running =
                balances.stream().filter(balance -> balance.kind() != null).toList();
        if (running.isEmpty()) {
            return Map.of();
        }
        Map<UUID, List<AccountRow>> rows =
                rows(establishmentId, running.stream().map(Balance::studentId).toList());
        List<UUID> meansIds =
                running.stream().map(Balance::meansId).filter(Objects::nonNull).toList();
        Map<UUID, List<Line>> lines = liveLines(meansIds);
        Map<UUID, BigDecimal> free = allocations
                .sources(
                        establishmentId,
                        running.stream()
                                .map(Balance::payerFamilyId)
                                .filter(Objects::nonNull)
                                .distinct()
                                .toList())
                .stream()
                .collect(Collectors.toMap(Source::meansId, Source::free));
        Map<UUID, OpeningBalanceEffect> effects = new HashMap<>();
        for (Balance balance : running) {
            List<AccountRow> ofStudent = rows.getOrDefault(balance.studentId(), List.of());
            effects.put(
                    balance.studentId(),
                    new OpeningBalanceEffect()
                            .studentId(balance.studentId())
                            .late(FeePlanViews.money(left(balance, ofStudent)))
                            .months(OpeningSharing.months(ofStudent, lines.getOrDefault(balance.meansId(), List.of())))
                            .credit(FeePlanViews.money(free.getOrDefault(balance.meansId(), ZERO))));
        }
        return effects;
    }

    private static BigDecimal left(Balance balance, List<AccountRow> rows) {
        return rows.stream()
                .filter(row -> row.id().equals(balance.installmentId()))
                .findFirst()
                .map(AccountRow::left)
                .orElse(ZERO);
    }

    /** What these students were charged here, in every school year, by student. */
    Map<UUID, List<AccountRow>> rows(UUID establishmentId, Collection<UUID> studentIds) {
        return accounts
                .rowsOfStudents(
                        establishmentId,
                        studentApi.children(studentIds).stream()
                                .collect(Collectors.toMap(FamilyChild::id, Function.identity())))
                .stream()
                .collect(Collectors.groupingBy(row -> row.installment().studentId()));
    }

    /** What these means pay now, by means: credit used later too. */
    Map<UUID, List<Line>> liveLines(Collection<UUID> meansIds) {
        return allocations.ofMeans(meansIds).stream()
                .filter(AllocationStore.Line::live)
                .collect(Collectors.groupingBy(
                        AllocationStore.Line::meansId,
                        Collectors.mapping(
                                line -> new Line(line.installmentId(), line.amount()), Collectors.toList())));
    }

    /** For the page of the student and of the family (AC-6, AC-11); null without a balance here. */
    @Nullable
    StudentOpeningBalance ofStudent(UUID establishmentId, UUID studentId) {
        Balance balance = store.of(establishmentId, studentId).orElse(null);
        if (balance == null || balance.kind() == null) {
            return null;
        }
        AccountRow debt = balance.kind() == Kind.OWED
                ? accounts.rowsById(establishmentId, List.of(balance.installmentId()))
                        .getFirst()
                : null;
        AccountRow.Label label = debt == null ? null : debt.label(planViews.today());
        return new StudentOpeningBalance()
                .kind(kind(balance.kind()))
                .amount(FeePlanViews.money(balance.amount()))
                .left(FeePlanViews.money(debt == null ? ZERO : debt.left()))
                .dueDate(balance.dueDate())
                .label(label == null ? null : InstallmentLabel.fromValue(label.name()))
                .recordedAt(PaymentViews.offset(balance.changedAt()))
                .recordedBy(people(List.of(balance)).apply(balance.changedBy()));
    }
}
