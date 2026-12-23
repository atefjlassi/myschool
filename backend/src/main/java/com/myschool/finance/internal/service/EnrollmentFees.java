package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.finance.internal.domain.FeeReviewRepository;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.StaffFamily;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.domain.SubscriptionRepository;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.EnrollmentLifecycle;
import com.myschool.student.FamilyMember;
import com.myschool.student.StudentApi;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Keeps the fees in step with the enrollments, in their transaction (F-104 AC-12, AC-32..AC-39, ADR-0017). */
@Component
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
class EnrollmentFees implements EnrollmentLifecycle {

    private final StudentFeeEngine engine;
    private final StudentFeeFileRepository fileRepository;
    private final InstallmentStore store;
    private final StudentDiscountRepository discountRepository;
    private final SubscriptionRepository subscriptionRepository;
    private final FeeReviewRepository reviewRepository;
    private final FeeReviews reviews;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final FeePlanViews views;

    @Override
    public void enrolled(Collection<Arrival> arrivals) {
        Key first = arrivals.iterator().next().key();
        Optional<FeePlan> active = engine.activePlan(first.establishmentId(), first.academicYearId(), true);
        if (active.isEmpty()) {
            return; // AC-4: charged at activation
        }
        PlanPrices prices = engine.prices(active.get());
        List<UUID> studentIds = arrivals.stream().map(a -> a.key().studentId()).toList();
        Map<UUID, StudentFeeFile> files = engine.files(studentIds, first.academicYearId());
        List<UUID> newcomers =
                studentIds.stream().filter(id -> !files.containsKey(id)).toList();
        Map<UUID, Integer> ranks = newcomers.isEmpty() ? Map.of() : engine.siblingRanks(newcomers, prices.year(), true);
        List<StudentFeeFile> saved = new ArrayList<>();
        for (Arrival arrival : arrivals) {
            UUID studentId = arrival.key().studentId();
            StudentFeeFile file = files.computeIfAbsent(
                    studentId, id -> StudentFeeEngine.newFile(prices.plan(), id, ranks.get(id), arrival.from()));
            // back in the same year: same rank, same discount (AC-38)
            file.setEndedOn(null);
            saved.add(file);
        }
        fileRepository.saveAllAndFlush(saved);
        giveAutomaticDiscounts(saved, Set.copyOf(newcomers), prices.year());

        Map<UUID, Rights> rights = engine.rights(saved, first.academicYearId());
        List<Installment> rows = store.ofStudents(studentIds, first.academicYearId());
        Map<UUID, List<Installment>> byStudent = rows.stream().collect(Collectors.groupingBy(Installment::studentId));
        InstallmentPlanner planner = engine.planner(prices, rows);
        engine.write(arrivals.stream()
                .map(arrival -> planner.plan(
                        StudentFeeEngine.subject(
                                files.get(arrival.key().studentId()),
                                arrival.offeredLevelId(),
                                rights.get(arrival.key().studentId())),
                        byStudent.getOrDefault(arrival.key().studentId(), List.of()),
                        new Change.Arrival(arrival.from(), arrival.leftOn(), arrival.chargeRegistration(), true)))
                .toList());
        for (Arrival arrival : arrivals) {
            List<Installment> known = byStudent.get(arrival.key().studentId());
            if (known != null) {
                reviews.back(arrival.key().studentId(), prices, known, arrival.from());
            }
        }
        reviews.siblingsBack(studentIds);
    }

    /** AC-25..AC-27: with the first fees; the staff one also when the family was marked while the student was away. */
    private void giveAutomaticDiscounts(List<StudentFeeFile> files, Set<UUID> newcomers, AcademicYearRef year) {
        Map<UUID, UUID> families =
                studentApi
                        .familyMembersOf(
                                files.stream().map(StudentFeeFile::getStudentId).toList())
                        .stream()
                        .collect(Collectors.toMap(FamilyMember::studentId, FamilyMember::familyId));
        Map<UUID, StaffFamily> marks = engine.staffFamilies(Set.copyOf(families.values()));
        Map<UUID, Rights> known = engine.rights(
                files.stream()
                        .filter(file -> !newcomers.contains(file.getStudentId()))
                        .toList(),
                year.id());
        List<StudentDiscount> discounts = new ArrayList<>();
        for (StudentFeeFile file : files) {
            StaffFamily mark = marks.get(families.get(file.getStudentId()));
            Rights rights = known.get(file.getStudentId());
            boolean hadStaff = rights != null
                    && rights.discounts().stream().anyMatch(discount -> discount.getType() == DiscountType.STAFF);
            StudentFeeEngine.automaticDiscounts(
                            rights == null ? file.getSiblingRank() : 1, hadStaff ? null : mark, year)
                    .forEach(discount -> {
                        discount.setStudentFeeFileId(file.getId());
                        discounts.add(discount);
                    });
        }
        discountRepository.saveAllAndFlush(discounts);
    }

    @Override
    public void levelChanged(LevelChange change) {
        Optional<EnrolledStudent> student =
                studentApi.findEnrolled(change.key().studentId(), change.key().academicYearId());
        student.flatMap(known -> engine.account(known, change.key().academicYearId(), true))
                .ifPresent(account -> {
                    Result result = engine.plan(
                            account.at(change.offeredLevelId()),
                            newLevel(student.get().enrolledOn(), change));
                    engine.write(List.of(result));
                    reviews.stillDue(
                            Type.DUE_AFTER_LEVEL_CHANGE,
                            account.file(),
                            result.stillDue(),
                            change.offeredLevelId(),
                            change.from());
                });
    }

    private Optional<Account> account(Key key) {
        return studentApi
                .findEnrolled(key.studentId(), key.academicYearId())
                .flatMap(student -> engine.account(student, key.academicYearId(), true));
    }

    /**
     * The level replaced on the day of arrival counts from the first period, fees charged once included. That day is
     * the one of the enrollment: billing can start on another one (AC-5, AC-13, AC-14).
     */
    static Change.NewLevel newLevel(LocalDate enrolledOn, LevelChange change) {
        return new Change.NewLevel(
                change.previousLevelId(),
                change.from(),
                change.feesFromMonth(),
                !change.from().isAfter(enrolledOn),
                change.onceFeeIds());
    }

    @Override
    public void ended(Key key, LocalDate lastDay) {
        // the plan stays active once it is: its lock keeps price changes out meanwhile
        Optional<Account> account = account(key);
        Optional<Result> result = account.map(known -> departure(known, lastDay));
        endSubscriptions(key, lastDay);
        account.ifPresent(known -> {
            known.file().setEndedOn(lastDay);
            fileRepository.saveAndFlush(known.file());
            engine.write(List.of(result.orElseThrow()));
            reviews.stillDue(
                    Type.DUE_AFTER_DEPARTURE, known.file(), result.get().stillDue(), null, lastDay);
            reviews.siblingsChanged(List.of(key.studentId()));
        });
    }

    /** AC-37: the month of the departure is the last one; a subscription that had not started goes away. */
    private void endSubscriptions(Key key, LocalDate lastDay) {
        LocalDate last = lastDay.withDayOfMonth(1);
        for (Subscription subscription : subscriptionRepository.findByStudentIdInAndAcademicYearId(
                List.of(key.studentId()), key.academicYearId())) {
            if (subscription.getFromMonth().isAfter(last)) {
                subscriptionRepository.delete(subscription);
            } else if (endsWith(subscription, lastDay)) {
                subscription.setToMonth(last);
            }
        }
        subscriptionRepository.flush();
    }

    /** True when a departure on {@code lastDay} shortens the subscription. */
    static boolean endsWith(Subscription subscription, LocalDate lastDay) {
        return subscription.getToMonth() == null || subscription.getToMonth().isAfter(lastDay.withDayOfMonth(1));
    }

    Result departure(Account account, LocalDate lastDay) {
        StudentFeeFile file = account.file();
        var ended = new InstallmentPlanner.Subject(
                file.getStudentId(),
                file.getEstablishmentId(),
                account.offeredLevelId(),
                account.rights(),
                file.getChargedFrom(),
                lastDay);
        return engine.planner(account.prices(), account.rows())
                .plan(ended, account.rows(), new Change.Departure(lastDay));
    }

    /** AC-36: the amounts go with the student; what depends on the family is to be decided, in both families. */
    @Override
    public void familyChanged(UUID studentId, UUID previousFamilyId) {
        LocalDate today = views.today();
        Map<UUID, StaffFamily> marks = engine.staffFamilies(studentApi.familyMembersOf(List.of(studentId)).stream()
                .map(FamilyMember::familyId)
                .collect(Collectors.toSet()));
        for (StudentFeeFile file : fileRepository.findByStudentIdInAndEndedOnIsNull(List.of(studentId))) {
            if (views.closed(academic.findYear(file.getAcademicYearId()).orElseThrow())) {
                continue;
            }
            List<StudentDiscount> running =
                    engine.rights(List.of(file), file.getAcademicYearId()).get(studentId).discounts().stream()
                            .filter(discount -> discount.getToMonth() == null
                                    || !discount.getToMonth().isBefore(today.withDayOfMonth(1)))
                            .toList();
            running.stream()
                    .filter(discount -> reviews.gives(file, discount))
                    .forEach(discount -> reviews.askAgain(Type.FAMILY_CHANGED, file, discount, today));
            boolean staff = running.stream().anyMatch(discount -> discount.getType() == DiscountType.STAFF);
            if (!marks.isEmpty() && !staff) {
                reviews.staffMarkAdded(file, marks.values().iterator().next().getFromMonth());
            } else if (marks.isEmpty()) {
                reviews.remove(List.of(studentId), Type.STAFF_MARK_ADDED);
            }
        }
        List<UUID> concerned = new ArrayList<>(List.of(studentId));
        studentApi.findFamily(previousFamilyId).ifPresent(family -> concerned.addAll(family.studentIds()));
        reviews.siblingsChanged(concerned);
    }

    @Override
    public void beforeRemoved(Collection<Key> keys, boolean leaving) {
        keys.stream()
                .collect(Collectors.groupingBy(key -> new Key(ANY, key.establishmentId(), key.academicYearId())))
                .forEach((year, group) -> {
                    engine.activePlan(year.establishmentId(), year.academicYearId(), true);
                    List<UUID> studentIds = group.stream().map(Key::studentId).toList();
                    List<Installment> rows = store.ofStudents(studentIds, year.academicYearId());
                    Collection<StudentFeeFile> files =
                            engine.files(studentIds, year.academicYearId()).values();
                    refusal(year.establishmentId(), year.academicYearId(), studentIds, rows, leaving)
                            .ifPresent(code -> {
                                throw ApiProblemException.conflict(code);
                            });
                    reviewRepository.deleteOf(studentIds, year.academicYearId());
                    subscriptionRepository.deleteOf(studentIds, year.academicYearId());
                    store.delete(studentIds, year.academicYearId());
                    if (!files.isEmpty()) {
                        discountRepository.deleteOf(
                                files.stream().map(StudentFeeFile::getId).toList());
                        fileRepository.deleteAllInBatch(files);
                        reviews.siblingsChanged(studentIds);
                    }
                });
    }

    private static final UUID ANY = new UUID(0, 0);

    /**
     * AC-39: why these fees cannot be removed with their enrollment.
     *
     * @param leaving a later school year, removed because the student leaves: only a payment stops it (AC-37)
     */
    Optional<String> refusal(
            UUID establishmentId, UUID academicYearId, List<UUID> studentIds, List<Installment> rows, boolean leaving) {
        if (!engine.paid(rows).isEmpty()) {
            return Optional.of(ProblemCodes.ENROLLMENT_IN_USE);
        }
        if (leaving) {
            return Optional.empty();
        }
        boolean touched = rows.stream().anyMatch(Installment::corrected)
                || !engine.subscriptions(studentIds, academicYearId).isEmpty()
                || engine.rights(engine.files(studentIds, academicYearId).values(), academicYearId).values().stream()
                        .flatMap(rights -> rights.discounts().stream())
                        .anyMatch(discount -> discount.getType() == DiscountType.INDIVIDUAL);
        if (touched) {
            return Optional.of(ProblemCodes.ENROLLMENT_IN_USE);
        }
        boolean due =
                rows.stream().anyMatch(row -> row.active() && !row.dueDate().isAfter(views.today()));
        return due && !engine.mayLowerDue(establishmentId)
                ? Optional.of(ProblemCodes.INSTALLMENT_ALREADY_DUE)
                : Optional.empty();
    }
}
