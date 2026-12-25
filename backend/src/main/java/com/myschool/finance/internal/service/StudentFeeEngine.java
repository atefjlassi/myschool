package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.DiscountRuleRepository;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeePeriodRepository;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeePlanStatus;
import com.myschool.finance.internal.domain.FeePrice;
import com.myschool.finance.internal.domain.FeePriceRepository;
import com.myschool.finance.internal.domain.FeeRepository;
import com.myschool.finance.internal.domain.FeeReview;
import com.myschool.finance.internal.domain.FeeReviewRepository;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.StaffFamily;
import com.myschool.finance.internal.domain.StaffFamilyRepository;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.domain.SubscriptionRepository;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.InstallmentPlanner.Subject;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.FamilyMember;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentApi;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * Loads what {@link InstallmentPlanner} needs, and writes what it decides (F-104 design, "How amounts change").
 * Call inside a transaction. Lock order: student (caller), plan, sibling ranks. Payments (F-105): money of the family,
 * students, plans, installments, means, receipt counter.
 */
@Component
@RequiredArgsConstructor
class StudentFeeEngine {

    private final FeePlanRepository planRepository;
    private final FeeRepository feeRepository;
    private final FeePeriodRepository periodRepository;
    private final FeePriceRepository priceRepository;
    private final DiscountRuleRepository ruleRepository;
    private final StudentFeeFileRepository fileRepository;
    private final StudentDiscountRepository discountRepository;
    private final SubscriptionRepository subscriptionRepository;
    private final StaffFamilyRepository staffRepository;
    private final FeeReviewRepository reviewRepository;
    private final InstallmentStore store;
    private final InstallmentPayments payments;
    private final InstallmentMoney money;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final EstablishmentAccess access;
    private final FeePlanViews views;
    private final EntityManager entityManager;

    /** Effect of a change of the plan on everyone (AC-10). */
    record PlanEffect(int students, BigDecimal difference, int correctedKept, int paidKept) {
        static final PlanEffect NONE = new PlanEffect(0, BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE), 0, 0);
    }

    // ------------------------------------------------------------------------------------- plan

    /**
     * The active plan of the year, or empty. {@code lock}: shared, so that an activation or a change of price
     * waits for this student, and this student for it.
     */
    Optional<FeePlan> activePlan(UUID establishmentId, UUID academicYearId, boolean lock) {
        Optional<FeePlan> plan = planRepository.findByEstablishmentIdAndAcademicYearId(establishmentId, academicYearId);
        if (lock) {
            plan.ifPresent(found -> entityManager.refresh(found, LockModeType.PESSIMISTIC_READ));
        }
        return plan.filter(found -> found.getStatus() == FeePlanStatus.ACTIVE);
    }

    /** The plans of these school years, by id, for an action on their installments (F-105): see {@link #activePlan}. */
    void lockPlans(UUID establishmentId, Collection<UUID> academicYearIds) {
        academicYearIds.stream()
                .distinct()
                .flatMap(yearId ->
                        planRepository.findByEstablishmentIdAndAcademicYearId(establishmentId, yearId).stream())
                .sorted(Comparator.comparing(FeePlan::getId))
                .forEach(plan -> entityManager.refresh(plan, LockModeType.PESSIMISTIC_READ));
    }

    PlanPrices prices(FeePlan plan) {
        entityManager.flush();
        AcademicYearRef year = academic.findYear(plan.getAcademicYearId()).orElseThrow();
        List<Fee> fees = feeRepository.findByFeePlanIdOrderBySortOrderAscIdAsc(plan.getId());
        List<UUID> ids = fees.stream().map(Fee::getId).toList();
        return new PlanPrices(
                plan,
                year,
                fees,
                periodRepository.findByFeeIdInOrderByStartDateAsc(ids).stream()
                        .collect(Collectors.groupingBy(FeePeriod::getFeeId)),
                priceRepository.findByFeeIdInOrderByFromMonthAsc(ids).stream()
                        .collect(Collectors.groupingBy(
                                FeePrice::getFeeId, Collectors.groupingBy(FeePrice::getOfferedLevelId))),
                ruleRepository.findByFeePlanIdOrderByFromMonthAscTypeAscChildRankAsc(plan.getId()));
    }

    InstallmentPlanner planner(PlanPrices prices, Collection<Installment> rows) {
        return new InstallmentPlanner(
                prices, views.today(), mayLowerDue(prices.plan().getEstablishmentId()), paid(rows));
    }

    Set<UUID> paid(Collection<Installment> rows) {
        return payments.paid(rows.stream().map(Installment::id).toList());
    }

    /** Rule 4: SECRETARY and ACCOUNTANT receive the money, so they cannot lower what is due. */
    boolean mayLowerDue(UUID establishmentId) {
        return access.can(establishmentId, "OWNER", "DIRECTOR");
    }

    // ------------------------------------------------------------------------------------- one student

    /** The fees of one student in a year, as they are now. */
    record Account(PlanPrices prices, StudentFeeFile file, UUID offeredLevelId, Rights rights, List<Installment> rows) {

        Account at(UUID otherLevelId) {
            return new Account(prices, file, otherLevelId, rights, rows);
        }

        Account with(Rights other) {
            return new Account(prices, file, offeredLevelId, other, rows);
        }
    }

    /**
     * The accounts of these students that have fees in this year; empty while the plan is a draft. {@code lock}:
     * see {@link #activePlan}; the caller has locked the students.
     */
    Map<UUID, Account> accounts(
            UUID establishmentId, UUID academicYearId, Collection<EnrolledStudent> students, boolean lock) {
        FeePlan plan = activePlan(establishmentId, academicYearId, lock).orElse(null);
        if (plan == null || students.isEmpty()) {
            return Map.of();
        }
        PlanPrices prices = prices(plan);
        List<UUID> ids = students.stream().map(EnrolledStudent::studentId).toList();
        Map<UUID, StudentFeeFile> files = files(ids, academicYearId);
        Map<UUID, Rights> rights = rights(files.values(), academicYearId);
        Map<UUID, List<Installment>> rows = rows(ids, academicYearId);
        return students.stream()
                .filter(student -> files.containsKey(student.studentId()))
                .collect(Collectors.toMap(
                        EnrolledStudent::studentId,
                        student -> new Account(
                                prices,
                                files.get(student.studentId()),
                                student.offeredLevelId(),
                                rights.get(student.studentId()),
                                rows.getOrDefault(student.studentId(), List.of()))));
    }

    /**
     * The student in a year where they have fees: enrolled, or gone from a later year that was already paid. Then the
     * enrollment is removed and the fees stay (F-105 AC-31).
     */
    Optional<EnrolledStudent> student(UUID studentId, UUID academicYearId) {
        return studentApi
                .findEnrolled(studentId, academicYearId)
                .or(() -> fileRepository
                        .findByStudentIdAndAcademicYearId(studentId, academicYearId)
                        .flatMap(file -> studentApi
                                .findStudent(studentId)
                                .flatMap(known -> gone(
                                        file,
                                        store.ofStudents(List.of(studentId), academicYearId),
                                        known.familyId(),
                                        known.names(),
                                        known.matricule()))));
    }

    /** The same for several students, in a fixed number of queries; one without fees is missing. */
    Map<UUID, EnrolledStudent> students(Collection<UUID> studentIds, UUID academicYearId) {
        Map<UUID, EnrolledStudent> students = studentApi.findEnrolled(studentIds, academicYearId).stream()
                .collect(Collectors.toMap(EnrolledStudent::studentId, Function.identity()));
        List<UUID> others =
                studentIds.stream().filter(id -> !students.containsKey(id)).toList();
        if (!others.isEmpty()) {
            Map<UUID, StudentFeeFile> files = files(others, academicYearId);
            Map<UUID, List<Installment>> rows = rows(files.keySet(), academicYearId);
            studentApi
                    .children(files.keySet())
                    .forEach(known -> gone(
                                    files.get(known.id()),
                                    rows.getOrDefault(known.id(), List.of()),
                                    known.familyId(),
                                    known.names(),
                                    known.matricule())
                            .ifPresent(student -> students.put(known.id(), student)));
        }
        return students;
    }

    private static Optional<EnrolledStudent> gone(
            StudentFeeFile file, List<Installment> rows, UUID familyId, PersonNames names, String matricule) {
        return rows.stream()
                .max(Comparator.comparing(Installment::startDate))
                .map(row -> new EnrolledStudent(
                        file.getStudentId(),
                        familyId,
                        names,
                        matricule,
                        file.getCreatedAt(),
                        file.getEstablishmentId(),
                        row.offeredLevelId(),
                        null,
                        file.getChargedFrom(),
                        file.getChargedFrom(),
                        file.getEndedOn()));
    }

    Optional<Account> account(EnrolledStudent student, UUID academicYearId, boolean lock) {
        return Optional.ofNullable(accounts(student.establishmentId(), academicYearId, List.of(student), lock)
                .get(student.studentId()));
    }

    Result plan(Account account, Change change) {
        return planner(account.prices(), account.rows())
                .plan(subject(account.file(), account.offeredLevelId(), account.rights()), account.rows(), change);
    }

    Map<UUID, List<Installment>> rows(Collection<UUID> studentIds, UUID academicYearId) {
        return store.ofStudents(studentIds, academicYearId).stream()
                .collect(Collectors.groupingBy(Installment::studentId));
    }

    /** By student. */
    Map<UUID, Rights> rights(Collection<StudentFeeFile> files, UUID academicYearId) {
        if (files.isEmpty()) {
            return Map.of();
        }
        entityManager.flush();
        Map<UUID, List<StudentDiscount>> discounts = discountRepository
                .findByStudentFeeFileIdInOrderByFromMonthAscIdAsc(
                        files.stream().map(StudentFeeFile::getId).toList())
                .stream()
                .collect(Collectors.groupingBy(StudentDiscount::getStudentFeeFileId));
        Map<UUID, List<Subscription>> subscriptions =
                subscriptions(files.stream().map(StudentFeeFile::getStudentId).toList(), academicYearId);
        return files.stream()
                .collect(Collectors.toMap(
                        StudentFeeFile::getStudentId,
                        file -> new Rights(
                                file.getSiblingRank(),
                                discounts.getOrDefault(file.getId(), List.of()),
                                subscriptions.getOrDefault(file.getStudentId(), List.of()))));
    }

    Map<UUID, List<Subscription>> subscriptions(Collection<UUID> studentIds, UUID academicYearId) {
        return subscriptionRepository.findByStudentIdInAndAcademicYearId(studentIds, academicYearId).stream()
                .collect(Collectors.groupingBy(Subscription::getStudentId));
    }

    static Subject subject(StudentFeeFile file, UUID offeredLevelId, Rights rights) {
        return new Subject(
                file.getStudentId(),
                file.getEstablishmentId(),
                offeredLevelId,
                rights,
                file.getChargedFrom(),
                file.getEndedOn());
    }

    void write(Collection<Result> results) {
        store.insert(results.stream().flatMap(r -> r.created().stream()).toList());
        List<Installment> changed = new ArrayList<>();
        results.forEach(result -> {
            changed.addAll(result.repriced());
            changed.addAll(result.cancelled());
        });
        store.update(changed);
        Set<UUID> released =
                results.stream().flatMap(r -> r.released().stream()).collect(Collectors.toSet());
        if (!released.isEmpty()) {
            Map<UUID, BigDecimal> amounts = new HashMap<>();
            results.forEach(result -> amounts.putAll(InstallmentMoney.amounts(result)));
            amounts.keySet().retainAll(released);
            money.release(changed.getFirst().establishmentId(), amounts, InstallmentMoney.RELEASED);
        }
        settle(results.stream().flatMap(r -> r.cancelled().stream()).toList());
    }

    /** A cancelled amount has nothing left to decide. */
    private void settle(List<Installment> cancelled) {
        if (cancelled.isEmpty()) {
            return;
        }
        Set<UUID> ids = cancelled.stream().map(Installment::id).collect(Collectors.toSet());
        removeFromReviews(cancelled.stream().map(Installment::studentId).collect(Collectors.toSet()), ids);
    }

    /** Takes these installments out of the open items; an item without any goes too. */
    void removeFromReviews(Collection<UUID> studentIds, Set<UUID> installmentIds) {
        for (FeeReview review : reviewRepository.findByStudentIdInAndStatus(studentIds, FeeReview.Status.OPEN)) {
            List<UUID> left = review.getInstallmentIds().stream()
                    .filter(id -> !installmentIds.contains(id))
                    .toList();
            if (review.getType().amounts() && left.isEmpty()) {
                reviewRepository.delete(review);
            } else if (left.size() < review.getInstallmentIds().size()) {
                review.setInstallmentIds(left);
            }
        }
        reviewRepository.flush();
    }

    // ------------------------------------------------------------------------------------- everyone

    /**
     * AC-10, AC-11, AC-15: after a change of prices, discounts or fees of an active plan.
     *
     * @param newPrices see {@link Change.PlanChange}
     */
    PlanEffect planChanged(FeePlan plan, LocalDate month, @Nullable Set<UUID> feeIds, Map<UUID, LocalDate> newPrices) {
        if (plan.getStatus() != FeePlanStatus.ACTIVE) {
            return PlanEffect.NONE;
        }
        PlanPrices prices = prices(plan);
        Map<UUID, UUID> levels = studentApi.enrolledInYear(plan.getAcademicYearId()).stream()
                .collect(Collectors.toMap(EnrolledStudent::studentId, EnrolledStudent::offeredLevelId));
        List<StudentFeeFile> files = fileRepository.findByFeePlanId(plan.getId());
        List<Installment> rows = store.ofStudents(
                files.stream().map(StudentFeeFile::getStudentId).toList(), plan.getAcademicYearId());
        Map<UUID, List<Installment>> byStudent = rows.stream().collect(Collectors.groupingBy(Installment::studentId));
        InstallmentPlanner planner = planner(prices, rows);
        Map<UUID, Rights> rights = rights(files, plan.getAcademicYearId());
        Change change = new Change.PlanChange(month, feeIds, newPrices);
        List<Result> results = files.stream()
                .filter(file -> levels.containsKey(file.getStudentId()))
                .map(file -> planner.plan(
                        subject(file, levels.get(file.getStudentId()), rights.get(file.getStudentId())),
                        byStudent.getOrDefault(file.getStudentId(), List.of()),
                        change))
                .toList();
        write(results);
        return new PlanEffect(
                (int) results.stream().filter(r -> !r.changesNothing()).count(),
                results.stream()
                        .map(r -> r.after().subtract(r.before()))
                        .reduce(BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE), BigDecimal::add),
                results.stream().mapToInt(Result::correctedKept).sum(),
                results.stream().mapToInt(Result::paidKept).sum());
    }

    // ------------------------------------------------------------------------------------- sibling ranks

    /**
     * AC-25: 1 + the brothers and sisters whose fees already run in a school year at the same time, in any
     * establishment. Students who get their fees together are ordered by the date of their file, then matricule.
     * {@code lock} false for a preview.
     */
    Map<UUID, Integer> siblingRanks(Collection<UUID> studentIds, AcademicYearRef year, boolean lock) {
        if (lock) {
            store.lockRanks();
        }
        List<FamilyMember> members = studentApi.familyMembersOf(studentIds);
        Map<UUID, UUID> families =
                members.stream().collect(Collectors.toMap(FamilyMember::studentId, FamilyMember::familyId));
        Set<UUID> newcomers = new HashSet<>(studentIds);
        Map<UUID, Optional<AcademicYearRef>> years = new HashMap<>();
        Map<UUID, Set<UUID>> running = new HashMap<>();
        for (StudentFeeFile file : fileRepository.findByStudentIdInAndEndedOnIsNull(
                members.stream().map(FamilyMember::studentId).toList())) {
            boolean sameTime = years.computeIfAbsent(file.getAcademicYearId(), academic::findYear)
                    .filter(other -> sameTime(other, year))
                    .isPresent();
            if (sameTime && !newcomers.contains(file.getStudentId())) {
                running.computeIfAbsent(families.get(file.getStudentId()), family -> new HashSet<>())
                        .add(file.getStudentId());
            }
        }
        Map<UUID, Integer> ranks = new HashMap<>();
        members.stream()
                .filter(member -> newcomers.contains(member.studentId()))
                .sorted(Comparator.comparing(FamilyMember::createdAt).thenComparing(FamilyMember::matricule))
                .forEach(member -> {
                    Set<UUID> before = running.computeIfAbsent(member.familyId(), family -> new HashSet<>());
                    before.add(member.studentId());
                    ranks.put(member.studentId(), before.size());
                });
        return ranks;
    }

    static boolean sameTime(AcademicYearRef one, AcademicYearRef other) {
        return !one.endDate().isBefore(other.startDate()) && !one.startDate().isAfter(other.endDate());
    }

    /** Families marked today, by family (AC-27). */
    Map<UUID, StaffFamily> staffFamilies(Collection<UUID> familyIds) {
        return staffRepository.findByFamilyIdInAndToMonthIsNull(familyIds).stream()
                .collect(Collectors.toMap(StaffFamily::getFamilyId, Function.identity()));
    }

    /** The automatic discounts of a student whose fees start: brother or sister, staff. Not saved. */
    static List<StudentDiscount> automaticDiscounts(int siblingRank, @Nullable StaffFamily mark, AcademicYearRef year) {
        LocalDate first = year.startDate().withDayOfMonth(1);
        List<StudentDiscount> discounts = new ArrayList<>();
        if (siblingRank > 1) {
            discounts.add(automatic(DiscountType.SIBLING, first, year));
        }
        if (mark != null) {
            discounts.add(automatic(
                    DiscountType.STAFF, mark.getFromMonth().isAfter(first) ? mark.getFromMonth() : first, year));
        }
        return discounts;
    }

    static StudentDiscount automatic(DiscountType type, LocalDate from, AcademicYearRef year) {
        return StudentDiscount.builder()
                .academicYearId(year.id())
                .type(type)
                .fromMonth(from)
                .build();
    }

    Map<UUID, StudentFeeFile> files(Collection<UUID> studentIds, UUID academicYearId) {
        return fileRepository.findByStudentIdInAndAcademicYearId(studentIds, academicYearId).stream()
                .collect(Collectors.toMap(StudentFeeFile::getStudentId, Function.identity()));
    }

    static StudentFeeFile newFile(FeePlan plan, UUID studentId, int rank, LocalDate chargedFrom) {
        return StudentFeeFile.builder()
                .studentId(studentId)
                .establishmentId(plan.getEstablishmentId())
                .academicYearId(plan.getAcademicYearId())
                .feePlanId(plan.getId())
                .siblingRank((short) rank)
                .chargedFrom(chargedFrom)
                .build();
    }
}
