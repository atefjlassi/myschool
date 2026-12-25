package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.FEE_REVIEW_DECIDED;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeeReview;
import com.myschool.finance.internal.domain.FeeReview.Status;
import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.finance.internal.domain.FeeReviewRepository;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.service.InstallmentPlanner.Paid;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.student.FamilyMember;
import com.myschool.student.LevelPeriod;
import com.myschool.student.PaidInstallments;
import com.myschool.student.StudentApi;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * Puts items in "to verify", and takes them out when their reason is gone (F-104 AC-30, AC-36, rule 4). Never
 * changes an amount. Call inside a transaction.
 */
@Component
@RequiredArgsConstructor
class FeeReviews {

    private final FeeReviewRepository repository;
    private final StudentFeeFileRepository fileRepository;
    private final StudentDiscountRepository discountRepository;
    private final FeePlanRepository planRepository;
    private final InstallmentStore store;
    private final StudentFeeEngine engine;
    private final FeePlanViews views;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final Clock clock;

    // ------------------------------------------------------------------------------------- amounts

    /**
     * Rule 4: amounts already due that the caller may not lower. An installment is in one open item only, the last.
     *
     * @param offeredLevelId the new level, for {@code DUE_AFTER_LEVEL_CHANGE} only
     */
    void stillDue(
            Type type,
            StudentFeeFile file,
            List<Installment> installments,
            @Nullable UUID offeredLevelId,
            LocalDate eventDate) {
        if (installments.isEmpty()) {
            return;
        }
        List<UUID> ids = installments.stream().map(Installment::id).toList();
        engine.removeFromReviews(List.of(file.getStudentId()), Set.copyOf(ids));
        repository.saveAndFlush(of(type, file)
                .installmentIds(ids)
                .offeredLevelId(offeredLevelId)
                .eventDate(eventDate)
                .build());
    }

    /**
     * F-105 AC-30, AC-31: later installments already paid or covered. An item is always written: open, or already
     * decided when the choice came with the action, so that it keeps who and when.
     *
     * @param offeredLevelId the new level, for {@code PAID_AFTER_LEVEL_CHANGE} only
     */
    void paid(
            Type type,
            StudentFeeFile file,
            List<Installment> installments,
            @Nullable UUID offeredLevelId,
            LocalDate eventDate,
            PaidInstallments choice) {
        if (installments.isEmpty()) {
            return;
        }
        List<UUID> ids = installments.stream().map(Installment::id).toList();
        engine.removeFromReviews(List.of(file.getStudentId()), Set.copyOf(ids));
        boolean later = choice == PaidInstallments.LATER;
        repository.saveAndFlush(of(type, file)
                .installmentIds(ids)
                .offeredLevelId(offeredLevelId)
                .eventDate(eventDate)
                .status(later ? Status.OPEN : choice == PaidInstallments.KEEP ? Status.KEPT : Status.ENDED)
                .decidedAt(later ? null : clock.instant())
                .decidedBy(later ? null : tenantContext.currentUserId().orElse(null))
                .build());
        if (!later) {
            auditLog.record(AuditEntry.builder(FEE_REVIEW_DECIDED)
                    .tenantId(tenantContext.requireTenant())
                    .target(TARGET_STUDENT, file.getStudentId())
                    .reason(choice == PaidInstallments.KEEP ? "KEEP" : "END")
                    .build());
        }
    }

    /** What waits for a decision about this year goes: the student left before it began. */
    void removeOpen(Collection<UUID> studentIds, UUID academicYearId) {
        repository.deleteAll(repository.findByStudentIdInAndStatus(studentIds, Status.OPEN).stream()
                .filter(review -> review.getAcademicYearId().equals(academicYearId))
                .toList());
        repository.flush();
    }

    /**
     * After a change that can reverse another one: subscribed again, back in the year, another level. The installments
     * that are owed again leave the items of the year. A kept item loses them too, because it can be opened again; it
     * stays, with who decided and when.
     *
     * @param account as it is after the change
     */
    void recheck(Account account) {
        List<FeeReview> items = undecided(account);
        if (items.isEmpty()) {
            return;
        }
        List<LevelPeriod> levels = studentApi.levelsOf(
                account.file().getStudentId(), account.file().getAcademicYearId());
        items.forEach(review -> withdraw(review, ReviewReasons.gone(review, account, levels)));
        repository.flush();
    }

    /**
     * Back in the same year at another level (F-105, gap 13): the return is never blocked and has no choice, so the
     * later months already paid at another price wait here, like after a level change. Not those already decided
     * "keep" for this level before the student left.
     *
     * @param paid what the return left alone because it is paid
     */
    void backAtAnotherLevel(Account account, List<Paid> paid, LocalDate from) {
        List<Installment> months = paid.stream()
                .filter(item -> laterMonthAtAnotherPrice(item, account.offeredLevelId(), from))
                .map(Paid::row)
                .toList();
        if (months.isEmpty()) {
            return;
        }
        Set<UUID> kept = undecided(account).stream()
                .filter(review -> review.getStatus() == Status.KEPT
                        && account.offeredLevelId().equals(review.getOfferedLevelId()))
                .flatMap(review -> review.getInstallmentIds().stream())
                .collect(Collectors.toSet());
        paid(
                Type.PAID_AFTER_LEVEL_CHANGE,
                account.file(),
                months.stream().filter(row -> !kept.contains(row.id())).toList(),
                account.offeredLevelId(),
                from,
                PaidInstallments.LATER);
    }

    private static boolean laterMonthAtAnotherPrice(Paid item, UUID offeredLevelId, LocalDate from) {
        Installment row = item.row();
        return !row.offeredLevelId().equals(offeredLevelId)
                && !row.periodKey().equals(FeePeriods.ONCE)
                && !row.startDate().isBefore(from)
                // without a price at the new level, nothing would be owed
                && (!item.after().active()
                        || row.amount().compareTo(item.after().amount()) != 0);
    }

    /** These installments follow a newer level change: the older ones have no say on them any more. */
    void levelReplaced(Account account, Set<UUID> installmentIds) {
        undecided(account).stream()
                .filter(review -> review.getType().newLevel())
                .forEach(review -> withdraw(review, installmentIds));
        repository.flush();
    }

    /** Open or kept, about amounts. */
    private List<FeeReview> undecided(Account account) {
        return repository
                .findByStudentIdAndAcademicYearIdAndStatusNot(
                        account.file().getStudentId(), account.file().getAcademicYearId(), Status.ENDED)
                .stream()
                .filter(review -> review.getType().amounts())
                .toList();
    }

    private void withdraw(FeeReview review, Set<UUID> installmentIds) {
        List<UUID> left = review.getInstallmentIds().stream()
                .filter(id -> !installmentIds.contains(id))
                .toList();
        if (left.size() == review.getInstallmentIds().size()) {
            return;
        }
        if (left.isEmpty() && review.getStatus() == Status.OPEN) {
            repository.delete(review);
        } else {
            review.setInstallmentIds(left);
        }
    }

    // ------------------------------------------------------------------------------------- discounts

    /** One item per discount and reason; a kept one is asked again. */
    void askAgain(Type type, StudentFeeFile file, StudentDiscount discount, LocalDate eventDate) {
        List<FeeReview> known =
                repository.findByStudentDiscountIdInAndStatusNot(List.of(discount.getId()), Status.ENDED).stream()
                        .filter(review -> review.getType() == type)
                        .toList();
        if (known.isEmpty()) {
            repository.saveAndFlush(of(type, file)
                    .studentDiscountId(discount.getId())
                    .eventDate(eventDate)
                    .build());
            return;
        }
        if (known.stream().noneMatch(review -> review.getStatus() == Status.OPEN)) {
            FeeReview review = known.getFirst();
            review.setStatus(Status.OPEN);
            review.setDecidedAt(null);
            review.setDecidedBy(null);
            repository.saveAndFlush(review);
        }
    }

    /** The family is marked, the student has no staff discount yet: OWNER or DIRECTOR of this school decides. */
    void staffMarkAdded(StudentFeeFile file, LocalDate fromMonth) {
        boolean known = open(file.getStudentId())
                .anyMatch(review -> review.getType() == Type.STAFF_MARK_ADDED
                        && review.getAcademicYearId().equals(file.getAcademicYearId()));
        if (!known) {
            repository.saveAndFlush(
                    of(Type.STAFF_MARK_ADDED, file).eventDate(fromMonth).build());
        }
    }

    /** Their reason is back, or they were decided another way. */
    void remove(Collection<UUID> studentIds, Type type) {
        repository.deleteAll(repository.findByStudentIdInAndStatus(studentIds, Status.OPEN).stream()
                .filter(review -> review.getType() == type)
                .toList());
        repository.flush();
    }

    void removeOf(StudentDiscount discount) {
        repository.deleteAll(
                repository.findByStudentDiscountIdInAndStatusNot(List.of(discount.getId()), Status.ENDED).stream()
                        .filter(review -> review.getStatus() == Status.OPEN)
                        .toList());
        repository.flush();
    }

    private java.util.stream.Stream<FeeReview> open(UUID studentId) {
        return repository.findByStudentIdInAndStatus(List.of(studentId), Status.OPEN).stream();
    }

    // ------------------------------------------------------------------------------------- brothers and sisters

    /** Brothers and sisters are back: only useful when an item waits. */
    void siblingsBack(Collection<UUID> studentIds) {
        List<UUID> members = studentApi.familyMembersOf(studentIds).stream()
                .map(FamilyMember::studentId)
                .toList();
        boolean waiting = repository.findByStudentIdInAndStatus(members, Status.OPEN).stream()
                .anyMatch(review -> review.getType() == Type.SIBLING_LEFT);
        if (waiting) {
            siblingsChanged(studentIds);
        }
    }

    /**
     * AC-30, design "Discounts": a child of rank <em>n</em> is listed while fewer than <em>n</em> - 1 brothers or
     * sisters have running fees, in the families of these students.
     */
    void siblingsChanged(Collection<UUID> studentIds) {
        List<FamilyMember> members = studentApi.familyMembersOf(studentIds);
        List<UUID> ids = members.stream().map(FamilyMember::studentId).toList();
        if (fileRepository.findByStudentIdInAndEndedOnIsNull(ids).stream()
                .noneMatch(file -> file.getSiblingRank() > 1)) {
            return;
        }
        // two departures at the same time must see each other
        store.lockRanks();
        Map<UUID, UUID> families =
                members.stream().collect(Collectors.toMap(FamilyMember::studentId, FamilyMember::familyId));
        List<StudentFeeFile> running = fileRepository.findByStudentIdInAndEndedOnIsNull(families.keySet());
        Map<UUID, StudentDiscount> discounts = discountRepository
                .findByStudentFeeFileIdInOrderByFromMonthAscIdAsc(running.stream()
                        .filter(file -> file.getSiblingRank() > 1)
                        .map(StudentFeeFile::getId)
                        .toList())
                .stream()
                .filter(discount -> discount.getType() == DiscountType.SIBLING && discount.getToMonth() == null)
                .collect(Collectors.toMap(StudentDiscount::getStudentFeeFileId, Function.identity()));
        if (discounts.isEmpty()) {
            return;
        }
        Map<UUID, AcademicYearRef> years = running.stream()
                .map(StudentFeeFile::getAcademicYearId)
                .distinct()
                .collect(Collectors.toMap(id -> id, id -> academic.findYear(id).orElseThrow()));
        for (StudentFeeFile file : running) {
            StudentDiscount discount = discounts.get(file.getId());
            AcademicYearRef year = years.get(file.getAcademicYearId());
            if (discount == null || views.closed(year)) {
                continue;
            }
            Set<UUID> others = new HashSet<>();
            for (StudentFeeFile other : running) {
                if (!other.getStudentId().equals(file.getStudentId())
                        && families.get(other.getStudentId()).equals(families.get(file.getStudentId()))
                        && StudentFeeEngine.sameTime(years.get(other.getAcademicYearId()), year)) {
                    others.add(other.getStudentId());
                }
            }
            List<FeeReview> known =
                    repository.findByStudentDiscountIdInAndStatusNot(List.of(discount.getId()), Status.ENDED);
            if (others.size() >= file.getSiblingRank() - 1) {
                repository.deleteAll(known.stream()
                        .filter(review -> review.getType() == Type.SIBLING_LEFT && review.getStatus() == Status.OPEN)
                        .toList());
            } else if (known.isEmpty() && gives(file, discount)) {
                repository.save(of(Type.SIBLING_LEFT, file)
                        .studentDiscountId(discount.getId())
                        .eventDate(views.today())
                        .build());
            }
        }
        repository.flush();
    }

    /** A discount without any effect is not worth a decision. */
    boolean gives(StudentFeeFile file, StudentDiscount discount) {
        if (discount.getType() == DiscountType.INDIVIDUAL) {
            return true;
        }
        LocalDate month = views.today().withDayOfMonth(1);
        return engine.prices(planRepository.findById(file.getFeePlanId()).orElseThrow())
                .gives(discount.getType(), file.getSiblingRank(), month);
    }

    private static FeeReview.FeeReviewBuilder of(Type type, StudentFeeFile file) {
        return FeeReview.builder()
                .studentId(file.getStudentId())
                .establishmentId(file.getEstablishmentId())
                .academicYearId(file.getAcademicYearId())
                .type(type)
                .status(Status.OPEN)
                .installmentIds(List.of());
    }
}
