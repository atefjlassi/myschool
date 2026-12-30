package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.AccountFamily;
import com.myschool.api.model.AccountGuardian;
import com.myschool.api.model.ChequeGroup;
import com.myschool.api.model.ChequeGroupTotal;
import com.myschool.api.model.FamilyContact;
import com.myschool.api.model.LateDays;
import com.myschool.api.model.LateFamily;
import com.myschool.api.model.LateFamilyPage;
import com.myschool.api.model.LateFamilyStudent;
import com.myschool.api.model.MoneyOverview;
import com.myschool.api.model.MoneyTotals;
import com.myschool.api.model.MoneyYearTotals;
import com.myschool.finance.internal.domain.ChequeSearch;
import com.myschool.finance.internal.domain.DueStore;
import com.myschool.finance.internal.domain.DueStore.YearSums;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.finance.internal.service.LateFamilies.Child;
import com.myschool.finance.internal.service.LateFamilies.Criteria;
import com.myschool.finance.internal.service.LateFamilies.Everybody;
import com.myschool.finance.internal.service.LateFamilies.Family;
import com.myschool.shared.persistence.Transactions;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.FamilyChild;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * The late families, the numbers everybody sees and the totals of the OWNER (F-106 AC-1 to AC-16, AC-29 to AC-36). Read
 * only, no audit event (AC-40). School totals are only in {@link #totals} (AC-31).
 */
@Service
@RequiredArgsConstructor
public class LateFamilyService {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);

    private final LateFamilies late;
    private final DueStore dues;
    private final ChequeSearch cheques;
    private final InstallmentStore installments;
    private final FamilyAccounts accounts;
    private final AccountViews accountViews;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final StudentFeeEngine engine;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final Transactions transactions;

    /** Filters as they come from the request. */
    public record Filters(
            @Nullable String q,
            @Nullable UUID offeredLevelId,
            @Nullable UUID schoolClassId,
            @Nullable LateDays lateDays,
            boolean rejectedCheque,
            boolean former) {

        private Criteria criteria() {
            return new Criteria(q, offeredLevelId, schoolClassId, lateDays, rejectedCheque, former);
        }

        @Override
        public String toString() {
            return "Filters[redacted]";
        }
    }

    // ------------------------------------------------------------------------------------- list

    /** {@code sort}: checked by the contract. */
    public LateFamilyPage list(UUID establishmentId, Filters filters, String sort, int page, int size) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            Everybody everybody = late.load(establishmentId);
            List<Family> found = late.matching(establishmentId, everybody, filters.criteria());
            List<Family> shown = found.stream()
                    .sorted(sort.startsWith("lateSince") ? LateFamilies.BY_AGE : LateFamilies.BY_AMOUNT)
                    .skip((long) page * size)
                    .limit(size)
                    .toList();
            return new LateFamilyPage()
                    .content(views(establishmentId, everybody.today(), shown))
                    .page(FamilyAccountService.metadata(page, size, found.size()));
        });
    }

    /** Names, phones, credit and classes, for the families of the page only. */
    private List<LateFamily> views(UUID establishmentId, LocalDate today, List<Family> shown) {
        List<UUID> ids = shown.stream().map(Family::id).toList();
        Map<UUID, Account> loaded = accounts.load(establishmentId, ids);
        Map<UUID, AccountFamily> named = accountViews.families(loaded.values());
        Map<UUID, String> phones = studentApi.primaryPhones(ids);
        Set<UUID> charged = installments.charged(
                establishmentId,
                loaded.values().stream()
                        .flatMap(account -> account.students().stream())
                        .map(FamilyChild::id)
                        .toList());
        Map<UUID, EnrolledStudent> placed = late.placements(establishmentId, today, charged);
        Collection<EnrolledStudent> placements = placed.values();
        Map<UUID, ClassRef> classes = academic
                .findClasses(placements.stream()
                        .map(EnrolledStudent::schoolClassId)
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList())
                .stream()
                .collect(Collectors.toMap(ClassRef::id, Function.identity()));
        Map<UUID, OfferedLevelRef> levels = academic
                .findOfferedLevels(placements.stream()
                        .map(EnrolledStudent::offeredLevelId)
                        .distinct()
                        .toList())
                .stream()
                .collect(Collectors.toMap(OfferedLevelRef::id, Function.identity()));
        return shown.stream()
                .map(family -> {
                    Account account = loaded.get(family.id());
                    AccountFamily view = named.get(family.id());
                    List<AccountGuardian> guardians = AccountViews.guardians(account);
                    Map<UUID, Child> owing = family.children().stream()
                            .collect(Collectors.toMap(item -> item.child().id(), Function.identity()));
                    return new LateFamily()
                            .family(view)
                            .guardians(guardians)
                            .contact(contact(view, guardians, phones.get(family.id())))
                            .students(account.students().stream()
                                    .filter(child -> charged.contains(child.id()))
                                    .map(child -> student(
                                            child, owing.get(child.id()), placed, establishmentId, classes, levels))
                                    .toList())
                            .late(FeePlanViews.money(family.late()))
                            .lateSince(family.lateSince())
                            .lateDays((int) family.days(today))
                            .lateOfEarlierYears(FeePlanViews.money(family.lateOfEarlierYears()))
                            .toCome(FeePlanViews.money(family.toCome()))
                            .credit(FeePlanViews.money(account.money().balance().credit()))
                            .rejectedCheque(family.rejectedCheque());
                })
                .toList();
    }

    /** AC-8, AC-10: nobody to call when the caller may not open the family. */
    private static @Nullable FamilyContact contact(
            AccountFamily family, List<AccountGuardian> guardians, @Nullable String phone) {
        return !Boolean.TRUE.equals(family.getVisible())
                ? null
                : guardians.stream()
                        .filter(guardian -> Boolean.TRUE.equals(guardian.getPrimary()))
                        .findFirst()
                        .map(guardian -> new FamilyContact().guardian(guardian).phone(phone))
                        .orElse(null);
    }

    /** @param owing null = nothing left for this child */
    private LateFamilyStudent student(
            FamilyChild child,
            @Nullable Child owing,
            Map<UUID, EnrolledStudent> placed,
            UUID establishmentId,
            Map<UUID, ClassRef> classes,
            Map<UUID, OfferedLevelRef> levels) {
        Optional<EnrolledStudent> placement = Optional.ofNullable(placed.get(child.id()));
        return new LateFamilyStudent()
                .student(accountViews.student(child))
                .className(placement
                        .map(EnrolledStudent::schoolClassId)
                        .map(classes::get)
                        .map(ClassRef::name)
                        .orElse(null))
                .levelShortCode(placement
                        .map(EnrolledStudent::offeredLevelId)
                        .map(levels::get)
                        .map(OfferedLevelRef::shortCode)
                        .orElse(null))
                .late(FeePlanViews.money(owing == null ? ZERO : owing.due().late()))
                .former(owing == null ? !child.establishmentId().equals(establishmentId) : owing.former());
    }

    // ------------------------------------------------------------------------------------- numbers

    /** AC-33, AC-35, AC-36: no amount in it. */
    public MoneyOverview overview(UUID establishmentId) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            LocalDate today = planViews.today();
            return new MoneyOverview()
                    .charged(dues.anyCharge(establishmentId))
                    .yearCharged(academic.currentYear(establishmentId, today)
                            .map(year -> dues.anyCharge(establishmentId, year.id()))
                            .orElse(true))
                    .lateFamilies(late.load(establishmentId).families().size())
                    .nextDueDate(dues.nextDueDate(establishmentId, today).orElse(null))
                    .cheques(ChequeListService.counts(cheques.counts(establishmentId, ChequeSearch.Filter.NONE, today)))
                    .anyCheque(cheques.any(establishmentId))
                    .unpricedStudents(unpriced(establishmentId, today));
        });
    }

    /** Students of the current year at a level without a tuition price; none while the prices are not active. */
    private int unpriced(UUID establishmentId, LocalDate today) {
        AcademicYearRef year = academic.currentYear(establishmentId, today).orElse(null);
        if (year == null) {
            return 0;
        }
        return engine.activePlan(establishmentId, year.id(), false)
                .map(engine::prices)
                .map(prices -> {
                    Set<UUID> levels = academic.offeredLevels(year.id()).stream()
                            .map(OfferedLevelRef::id)
                            .filter(level -> !prices.hasTuition(level))
                            .collect(Collectors.toSet());
                    return levels.isEmpty()
                            ? 0
                            : (int) studentApi.enrolledInYear(year.id()).stream()
                                    .filter(student -> student.endedOn() == null)
                                    .filter(student -> levels.contains(student.offeredLevelId()))
                                    .count();
                })
                .orElse(0);
    }

    // ------------------------------------------------------------------------------------- totals

    /** AC-29, AC-30, AC-32: for the OWNER only. */
    public MoneyTotals totals(UUID establishmentId, Filters filters) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            Everybody everybody = late.load(establishmentId);
            Criteria criteria = filters.criteria();
            LocalDate today = everybody.today();
            return new MoneyTotals()
                    .late(FeePlanViews.money(everybody.late()))
                    .lateFamilies(everybody.families().size())
                    .lateOfEarlierYears(FeePlanViews.money(everybody.lateOfEarlierYears()))
                    .toCome(FeePlanViews.money(everybody.toCome()))
                    .cheques(cheques.counts(establishmentId, ChequeSearch.Filter.NONE, today).entrySet().stream()
                            .map(entry -> new ChequeGroupTotal()
                                    .group(ChequeGroup.fromValue(entry.getKey().name()))
                                    .count(entry.getValue().count())
                                    .total(FeePlanViews.money(entry.getValue().total())))
                            .toList())
                    .foundLate(
                            criteria.any()
                                    ? FeePlanViews.money(FamilyMoney.sum(
                                            late.matching(establishmentId, everybody, criteria).stream(), Family::late))
                                    : null)
                    .year(academic.currentYear(establishmentId, today)
                            .map(year -> year(year, dues.year(establishmentId, year.id(), today)))
                            .orElse(null));
        });
    }

    private static MoneyYearTotals year(AcademicYearRef year, YearSums sums) {
        return new MoneyYearTotals()
                .academicYearLabel(year.label())
                .charged(FeePlanViews.money(sums.charged()))
                .paid(FeePlanViews.money(sums.paid()))
                .covered(FeePlanViews.money(sums.covered()))
                .late(FeePlanViews.money(sums.late()))
                .toCome(FeePlanViews.money(sums.toCome()));
    }
}
