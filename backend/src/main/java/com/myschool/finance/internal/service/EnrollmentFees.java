package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.finance.internal.domain.FeeReviewRepository;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.CancelReason;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.OpeningBalanceStore;
import com.myschool.finance.internal.domain.StaffFamily;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.domain.SubscriptionRepository;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Paid;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.EnrollmentLifecycle;
import com.myschool.student.FamilyMember;
import com.myschool.student.PaidInstallments;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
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
    private final InstallmentMoney money;
    private final OpeningStarts openingStarts;
    private final OpeningBalanceStore openings;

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
        Map<UUID, Result> results = new LinkedHashMap<>();
        for (Arrival arrival : arrivals) {
            UUID studentId = arrival.key().studentId();
            results.put(
                    studentId,
                    planner.plan(
                            StudentFeeEngine.subject(
                                    files.get(studentId), arrival.offeredLevelId(), rights.get(studentId)),
                            byStudent.getOrDefault(studentId, List.of()),
                            new Change.Arrival(arrival.from(), arrival.leftOn(), arrival.chargeRegistration(), true)));
        }
        engine.write(results.values());
        for (Arrival arrival : arrivals) {
            List<Installment> known = byStudent.get(arrival.key().studentId());
            if (known != null) {
                // the periods from that day are owed again; the services are not
                UUID studentId = arrival.key().studentId();
                Account account = new Account(
                        prices, files.get(studentId), arrival.offeredLevelId(), rights.get(studentId), known);
                reviews.recheck(account);
                reviews.backAtAnotherLevel(account, results.get(studentId).paid(), arrival.from());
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
    public void levelChanged(LevelChange change, PaidInstallments paid) {
        Optional<EnrolledStudent> student =
                studentApi.findEnrolled(change.key().studentId(), change.key().academicYearId());
        student.flatMap(known -> engine.account(known, change.key().academicYearId(), true))
                .ifPresent(account -> {
                    Account after = account.at(change.offeredLevelId());
                    Change.NewLevel newLevel = newLevel(student.get().enrolledOn(), change);
                    Result result = engine.plan(after, newLevel);
                    engine.write(List.of(chosen(result, paid)));
                    // before the new items: the month can have been put back in the past (AC-34)
                    reviews.levelReplaced(
                            after, engine.planner(after.prices(), after.rows()).covered(after.rows(), newLevel));
                    reviews.recheck(after);
                    reviews.paid(
                            Type.PAID_AFTER_LEVEL_CHANGE,
                            account.file(),
                            result.paid().stream().map(Paid::row).toList(),
                            change.offeredLevelId(),
                            change.from(),
                            paid);
                    reviews.stillDue(
                            Type.DUE_AFTER_LEVEL_CHANGE,
                            account.file(),
                            result.stillDue(),
                            change.offeredLevelId(),
                            change.from());
                });
    }

    /** F-105 AC-30. */
    static Result chosen(Result result, PaidInstallments paid) {
        return paid == PaidInstallments.RELEASE ? result.releasing() : result;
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
    public void ended(Key key, LocalDate lastDay, PaidInstallments paid) {
        // the plan stays active once it is: its lock keeps price changes out meanwhile
        Optional<Account> account = account(key);
        lockRanksBeforeMoney(paid);
        Optional<Result> result = account.map(known -> departure(known, lastDay));
        endSubscriptions(key, lastDay);
        account.ifPresent(known -> {
            known.file().setEndedOn(lastDay);
            fileRepository.saveAndFlush(known.file());
            engine.write(List.of(chosen(result.orElseThrow(), paid)));
            reviews.paid(
                    Type.PAID_AFTER_DEPARTURE,
                    known.file(),
                    result.get().paid().stream().map(Paid::row).toList(),
                    null,
                    lastDay,
                    paid);
            reviews.stillDue(
                    Type.DUE_AFTER_DEPARTURE, known.file(), result.get().stillDue(), null, lastDay);
            reviews.siblingsChanged(List.of(key.studentId()));
        });
    }

    /**
     * Ranks come before installments and means (F-105 design, "Locks and concurrency"), and the brothers and sisters
     * are looked at last: two of them who leave at the same time can have one payment on both.
     */
    private void lockRanksBeforeMoney(PaidInstallments paid) {
        if (paid == PaidInstallments.RELEASE) {
            store.lockRanks();
        }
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
    public void beforeRemoved(Collection<Key> keys, @Nullable LocalDate leftOn, PaidInstallments paid) {
        keys.stream()
                .collect(Collectors.groupingBy(key -> new Key(ANY, key.establishmentId(), key.academicYearId())))
                .forEach((year, group) -> {
                    engine.activePlan(year.establishmentId(), year.academicYearId(), true);
                    List<UUID> studentIds = group.stream().map(Key::studentId).toList();
                    List<Installment> rows = store.ofStudents(studentIds, year.academicYearId());
                    if (leftOn == null) {
                        refusal(year.establishmentId(), year.academicYearId(), studentIds, rows)
                                .ifPresent(code -> {
                                    throw ApiProblemException.conflict(code);
                                });
                        remove(studentIds, year.academicYearId());
                        if (ofOpenings(year.establishmentId(), year.academicYearId())) {
                            openings.deleteRemoved(studentIds);
                            store.deleteRemovedOpenings(studentIds);
                        }
                        return;
                    }
                    lockRanksBeforeMoney(paid);
                    // F-105 AC-31: never refused; what is paid stays, with its fee file
                    Set<UUID> withMoney = engine.paid(rows);
                    Map<UUID, List<Installment>> kept = rows.stream()
                            .filter(row -> withMoney.contains(row.id()))
                            .collect(Collectors.groupingBy(Installment::studentId));
                    remove(
                            studentIds.stream()
                                    .filter(id -> !kept.containsKey(id))
                                    .toList(),
                            year.academicYearId());
                    if (!kept.isEmpty()) {
                        reviews.removeOpen(kept.keySet(), year.academicYearId());
                        subscriptionRepository.deleteOf(kept.keySet(), year.academicYearId());
                        store.delete(rows.stream()
                                .filter(row -> kept.containsKey(row.studentId()) && !withMoney.contains(row.id()))
                                .map(Installment::id)
                                .toList());
                        Map<UUID, StudentFeeFile> files = engine.files(kept.keySet(), year.academicYearId());
                        kept.forEach((studentId, paidRows) -> leave(files.get(studentId), paidRows, leftOn, paid));
                        reviews.siblingsChanged(kept.keySet());
                    }
                });
    }

    /** What {@link #beforeRemoved} does to these fees when the student leaves, for its preview. */
    Result removal(List<Installment> rows) {
        List<Installment> active = rows.stream().filter(Installment::active).toList();
        Set<UUID> withMoney = engine.paid(active);
        List<Installment> gone = active.stream()
                .filter(row -> !withMoney.contains(row.id()))
                .map(row -> row.cancelled(CancelReason.DEPARTURE))
                .toList();
        BigDecimal before = InstallmentPlanner.total(active);
        return new Result(
                List.of(),
                List.of(),
                gone,
                before,
                before.subtract(InstallmentPlanner.sum(gone)),
                0,
                active.stream()
                        .filter(row -> withMoney.contains(row.id()))
                        .map(row -> new Paid(row, row.cancelled(CancelReason.DEPARTURE)))
                        .toList(),
                Set.of(),
                List.of());
    }

    private void leave(StudentFeeFile file, List<Installment> paidRows, LocalDate leftOn, PaidInstallments paid) {
        file.setEndedOn(leftOn);
        fileRepository.saveAndFlush(file);
        if (paid == PaidInstallments.RELEASE) {
            store.update(paidRows.stream()
                    .map(row -> row.cancelled(CancelReason.DEPARTURE))
                    .toList());
            Map<UUID, BigDecimal> amounts = new HashMap<>();
            paidRows.forEach(row -> amounts.put(row.id(), null));
            money.release(file.getEstablishmentId(), amounts, InstallmentMoney.RELEASED);
        }
        reviews.paid(Type.PAID_AFTER_DEPARTURE, file, paidRows, null, leftOn, paid);
    }

    private void remove(List<UUID> studentIds, UUID academicYearId) {
        if (studentIds.isEmpty()) {
            return;
        }
        Collection<StudentFeeFile> files =
                engine.files(studentIds, academicYearId).values();
        reviewRepository.deleteOf(studentIds, academicYearId);
        subscriptionRepository.deleteOf(studentIds, academicYearId);
        store.delete(studentIds, academicYearId);
        if (!files.isEmpty()) {
            discountRepository.deleteOf(
                    files.stream().map(StudentFeeFile::getId).toList());
            fileRepository.deleteAllInBatch(files);
            reviews.siblingsChanged(studentIds);
        }
    }

    /** The opening balances go with the enrollments of the first year billed (F-110 AC-17). */
    private boolean ofOpenings(UUID establishmentId, UUID academicYearId) {
        return openingStarts
                .find(establishmentId)
                .filter(start -> start.year().id().equals(academicYearId))
                .isPresent();
    }

    private static final UUID ANY = new UUID(0, 0);

    /**
     * AC-39, F-105 AC-34: why these fees cannot be removed with an enrollment made by mistake. Only a live amount counts
     * as paid. An opening balance too, also one that is all credit (F-110 AC-17).
     */
    Optional<String> refusal(UUID establishmentId, UUID academicYearId, List<UUID> studentIds, List<Installment> rows) {
        if (!engine.paid(rows).isEmpty()
                || ofOpenings(establishmentId, academicYearId) && openings.any(establishmentId, studentIds)) {
            return Optional.of(ProblemCodes.ENROLLMENT_IN_USE);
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
