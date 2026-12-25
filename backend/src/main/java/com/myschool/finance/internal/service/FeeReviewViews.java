package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.FeeReviewStatus;
import com.myschool.api.model.FeeReviewType;
import com.myschool.api.model.FeeStudentRef;
import com.myschool.api.model.MoneyPerson;
import com.myschool.finance.internal.domain.FeeReview;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.FamilyChild;
import com.myschool.student.StudentApi;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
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
import org.springframework.stereotype.Component;

/**
 * Builds the lines of "to verify" (F-104 AC-30). What a page needs is read together, by school year: the number of
 * queries depends on the school years of the page, never on its lines. Call inside a transaction.
 */
@Component
@RequiredArgsConstructor
class FeeReviewViews {

    private final StudentFeeEngine engine;
    private final StudentFeeViews views;
    private final AccountViews accountViews;
    private final InstallmentStore store;
    private final StudentDiscountRepository discountRepository;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;

    /** What the lines of one school year share. */
    private record School(
            EstablishmentRef establishment,
            Map<UUID, FeeStudentRef> students,
            Map<UUID, StudentFeeFile> files,
            @Nullable PlanPrices prices,
            Map<UUID, List<Installment>> rows,
            Map<UUID, com.myschool.api.model.Installment> installments) {}

    com.myschool.api.model.FeeReview view(FeeReview review) {
        return views(List.of(review)).getFirst();
    }

    /** In the order given. */
    List<com.myschool.api.model.FeeReview> views(List<FeeReview> reviews) {
        Map<UUID, StudentDiscount> discounts = discounts(reviews);
        Function<UUID, MoneyPerson> people = accountViews.people(reviews.stream()
                .map(FeeReview::getCreatedBy)
                .filter(Objects::nonNull)
                .toList());
        Map<UUID, UUID> schoolToday = schoolToday(reviews);
        // a school year belongs to one establishment
        Map<UUID, School> schools = new HashMap<>();
        reviews.stream()
                .collect(Collectors.groupingBy(FeeReview::getAcademicYearId))
                .forEach((yearId, group) -> schools.put(yearId, school(yearId, group)));
        return reviews.stream()
                .map(review -> view(review, schools.get(review.getAcademicYearId()), discounts, people, schoolToday))
                .toList();
    }

    private School school(UUID yearId, List<FeeReview> reviews) {
        AcademicYearRef year = academic.findYear(yearId).orElseThrow();
        Set<UUID> studentIds = reviews.stream().map(FeeReview::getStudentId).collect(Collectors.toSet());
        Map<UUID, EnrolledStudent> students = engine.students(studentIds, yearId);
        Set<UUID> asked = reviews.stream()
                .flatMap(review -> review.getInstallmentIds().stream())
                .collect(Collectors.toSet());
        List<Installment> rows = asked.isEmpty()
                ? List.of()
                : store.ofStudents(studentIds, yearId).stream()
                        .filter(row -> row.active() && asked.contains(row.id()))
                        .toList();
        boolean discounts = reviews.stream().anyMatch(review -> review.getStudentDiscountId() != null);
        PlanPrices prices = rows.isEmpty() && !discounts
                ? null
                : engine.activePlan(year.establishmentId(), yearId, false)
                        .map(engine::prices)
                        .orElseThrow();
        return new School(
                views.establishment(year.establishmentId()),
                views.refs(students.values(), year),
                discounts ? engine.files(studentIds, yearId) : Map.of(),
                prices,
                rows.stream().collect(Collectors.groupingBy(Installment::studentId)),
                rows.isEmpty()
                        ? Map.of()
                        : views.installments(prices, rows).stream()
                                .collect(Collectors.toMap(
                                        com.myschool.api.model.Installment::getId, Function.identity())));
    }

    private Map<UUID, StudentDiscount> discounts(Collection<FeeReview> reviews) {
        Set<UUID> ids = reviews.stream()
                .map(FeeReview::getStudentDiscountId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        return ids.isEmpty()
                ? Map.of()
                : discountRepository.findAllById(ids).stream()
                        .collect(Collectors.toMap(StudentDiscount::getId, Function.identity()));
    }

    /** Where the students who left are now. */
    private Map<UUID, UUID> schoolToday(Collection<FeeReview> reviews) {
        return studentApi
                .children(reviews.stream()
                        .filter(review -> review.getType().departure())
                        .map(FeeReview::getStudentId)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(FamilyChild::id, FamilyChild::establishmentId));
    }

    private com.myschool.api.model.FeeReview view(
            FeeReview review,
            School school,
            Map<UUID, StudentDiscount> discounts,
            Function<UUID, MoneyPerson> people,
            Map<UUID, UUID> schoolToday) {
        UUID studentId = review.getStudentId();
        Set<UUID> asked = new HashSet<>(review.getInstallmentIds());
        return new com.myschool.api.model.FeeReview()
                .id(review.getId())
                .version(review.getVersion())
                .type(FeeReviewType.fromValue(review.getType().name()))
                .status(FeeReviewStatus.fromValue(review.getStatus().name()))
                .student(Optional.ofNullable(school.students().get(studentId)).orElseThrow())
                .establishment(school.establishment())
                .academicYearId(review.getAcademicYearId())
                .createdAt(review.getCreatedAt().atOffset(ZoneOffset.UTC))
                .discount(
                        review.getStudentDiscountId() == null
                                ? null
                                : views.discount(
                                        discounts.get(review.getStudentDiscountId()),
                                        school.files().get(studentId),
                                        school.prices()))
                .installments(school.rows().getOrDefault(studentId, List.of()).stream()
                        .filter(row -> asked.contains(row.id()))
                        .map(row -> school.installments().get(row.id()))
                        .toList())
                .createdBy(review.getCreatedBy() == null ? null : people.apply(review.getCreatedBy()))
                .movedAway(review.getType().departure()
                        && schoolToday.containsKey(studentId)
                        && !schoolToday.get(studentId).equals(review.getEstablishmentId()))
                .eventDate(review.getEventDate());
    }
}
