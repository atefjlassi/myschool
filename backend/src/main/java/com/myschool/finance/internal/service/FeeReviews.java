package com.myschool.finance.internal.service;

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
import com.myschool.student.FamilyMember;
import com.myschool.student.StudentApi;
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

    /** Back in the year: the periods from that day are owed again; their services are not. */
    void back(UUID studentId, PlanPrices prices, List<Installment> rows, LocalDate from) {
        Set<UUID> services = prices.fees().stream()
                .filter(fee -> fee.getSchoolServiceId() != null)
                .map(fee -> fee.getId())
                .collect(Collectors.toSet());
        engine.removeFromReviews(
                List.of(studentId),
                rows.stream()
                        .filter(row -> !row.endDate().isBefore(from) && !services.contains(row.feeId()))
                        .map(Installment::id)
                        .collect(Collectors.toSet()));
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
