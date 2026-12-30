package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.LateDays;
import com.myschool.finance.internal.domain.DueStore;
import com.myschool.finance.internal.domain.DueStore.StudentDue;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.FamilyChild;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * Who owes what in one establishment (F-106 AC-1 to AC-16): one row per student who owes something, put together by
 * family and filtered here, because names and classes belong to the student module (ADR-0027). Call inside a
 * transaction.
 */
@Component
@RequiredArgsConstructor
class LateFamilies {

    private final DueStore dues;
    private final PaymentTexts texts;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final FeePlanViews planViews;

    /** Filters of the list (AC-13); null or false = not used. */
    record Criteria(
            @Nullable String q,
            @Nullable UUID offeredLevelId,
            @Nullable UUID schoolClassId,
            @Nullable LateDays lateDays,
            boolean rejectedCheque,
            boolean former) {

        boolean any() {
            return q != null
                    || offeredLevelId != null
                    || schoolClassId != null
                    || lateDays != null
                    || rejectedCheque
                    || former;
        }

        @Override
        public String toString() {
            return "Criteria[redacted]";
        }
    }

    /** A child who owes something here, and where they were last placed in the current school year. */
    record Child(
            FamilyChild child, StudentDue due, @Nullable EnrolledStudent placement, boolean former) {

        boolean late() {
            return due.late().signum() > 0;
        }
    }

    /** @param lateSince the oldest late due date */
    record Family(
            UUID id,
            List<Child> children,
            BigDecimal late,
            LocalDate lateSince,
            BigDecimal lateOfEarlierYears,
            BigDecimal toCome,
            boolean rejectedCheque) {

        long days(LocalDate today) {
            return ChronoUnit.DAYS.between(lateSince, today);
        }
    }

    /**
     * Everybody.
     *
     * @param toCome of every student, also of families with nothing late
     */
    record Everybody(LocalDate today, List<Family> families, BigDecimal toCome) {

        BigDecimal late() {
            return FamilyMoney.sum(families.stream(), Family::late);
        }

        BigDecimal lateOfEarlierYears() {
            return FamilyMoney.sum(families.stream(), Family::lateOfEarlierYears);
        }
    }

    /** AC-12: highest amount first. Same amount: the oldest, then the id, so that no page repeats a family. */
    static final Comparator<Family> BY_AMOUNT = Comparator.comparing(Family::late, Comparator.reverseOrder())
            .thenComparing(Family::lateSince)
            .thenComparing(Family::id);

    static final Comparator<Family> BY_AGE = Comparator.comparing(Family::lateSince)
            .thenComparing(Family::late, Comparator.reverseOrder())
            .thenComparing(Family::id);

    Everybody load(UUID establishmentId) {
        LocalDate today = planViews.today();
        AcademicYearRef current = academic.currentYear(establishmentId, today).orElse(null);
        List<StudentDue> owing = dues.owing(establishmentId, today, before(establishmentId, current));
        List<UUID> lateIds = owing.stream()
                .filter(due -> due.late().signum() > 0)
                .map(StudentDue::studentId)
                .toList();
        // the children of the late families who owe something, late or not
        Map<UUID, StudentDue> byStudent =
                owing.stream().collect(Collectors.toMap(StudentDue::studentId, Function.identity()));
        List<FamilyChild> children = studentApi.children(byStudent.keySet());
        Set<UUID> archived = studentApi.archived(lateIds);
        Set<UUID> rejected = lateIds.isEmpty() ? Set.of() : dues.lateByRejection(establishmentId, today);
        Map<UUID, EnrolledStudent> placements = current == null
                ? Map.of()
                : studentApi.findEnrolled(lateIds, current.id()).stream()
                        .collect(Collectors.toMap(EnrolledStudent::studentId, Function.identity()));
        Map<UUID, List<Child>> byFamily = new HashMap<>();
        for (FamilyChild child : children) {
            boolean former =
                    archived.contains(child.id()) || !child.establishmentId().equals(establishmentId);
            byFamily.computeIfAbsent(child.familyId(), id -> new ArrayList<>())
                    .add(new Child(child, byStudent.get(child.id()), placements.get(child.id()), former));
        }
        List<Family> families = new ArrayList<>();
        byFamily.forEach((id, items) -> items.stream()
                .map(item -> item.due().lateSince())
                .filter(Objects::nonNull)
                .min(Comparator.naturalOrder())
                .ifPresent(since -> families.add(new Family(
                        id,
                        items,
                        FamilyMoney.sum(items.stream(), item -> item.due().late()),
                        since,
                        FamilyMoney.sum(items.stream(), item -> item.due().lateOfEarlierYears()),
                        FamilyMoney.sum(items.stream(), item -> item.due().toCome()),
                        items.stream()
                                .anyMatch(item -> rejected.contains(item.child().id()))))));
        return new Everybody(today, families, FamilyMoney.sum(owing.stream(), StudentDue::toCome));
    }

    /** School years that began before this one. */
    Set<UUID> before(UUID establishmentId, @Nullable AcademicYearRef year) {
        return year == null
                ? Set.of()
                : academic.years(establishmentId).stream()
                        .filter(other -> other.startDate().isBefore(year.startDate()))
                        .map(AcademicYearRef::id)
                        .collect(Collectors.toSet());
    }

    /** AC-13 to AC-15: chooses families, never changes their amounts. */
    List<Family> matching(UUID establishmentId, Everybody everybody, Criteria criteria) {
        LocalDate today = everybody.today();
        Predicate<Family> filter = family -> true;
        if (criteria.q() != null && !criteria.q().isBlank()) {
            Set<UUID> named = new HashSet<>(texts.families(establishmentId, criteria.q()));
            filter = filter.and(family -> named.contains(family.id()));
        }
        if (criteria.offeredLevelId() != null || criteria.schoolClassId() != null) {
            filter = filter.and(family ->
                    family.children().stream().anyMatch(child -> child.late() && placed(child.placement(), criteria)));
        }
        if (criteria.lateDays() != null) {
            filter = filter.and(family -> in(criteria.lateDays(), family.days(today)));
        }
        if (criteria.rejectedCheque()) {
            filter = filter.and(Family::rejectedCheque);
        }
        if (criteria.former()) {
            filter = filter.and(family -> family.children().stream().anyMatch(child -> child.late() && child.former()));
        }
        return everybody.families().stream().filter(filter).toList();
    }

    private static boolean placed(@Nullable EnrolledStudent placement, Criteria criteria) {
        return placement != null
                && (criteria.offeredLevelId() == null
                        || criteria.offeredLevelId().equals(placement.offeredLevelId()))
                && (criteria.schoolClassId() == null || criteria.schoolClassId().equals(placement.schoolClassId()));
    }

    static boolean in(LateDays range, long days) {
        return switch (range) {
            case UP_TO_30 -> days <= 30;
            case FROM_31_TO_60 -> days > 30 && days <= 60;
            case OVER_60 -> days > 60;
        };
    }

    /** Where these students are in the current year here, for the names of the classes: late or not (AC-1). */
    Map<UUID, EnrolledStudent> placements(UUID establishmentId, LocalDate today, Collection<UUID> studentIds) {
        return academic.currentYear(establishmentId, today)
                .map(year -> studentApi.findEnrolled(studentIds, year.id()).stream()
                        .collect(Collectors.toMap(EnrolledStudent::studentId, Function.identity())))
                .orElse(Map.of());
    }
}
