package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.AcademicYearRepository;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.EstablishmentScope;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** School year and number of classes for the home page (F-102 AC-37), over the caller's establishments. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AcademicOverviewService {

    /**
     * @param yearLabel null when no establishment has a year, or when their labels differ
     * @param activeClassCount active classes of those years
     */
    public record Overview(@Nullable String yearLabel, long activeClassCount) {}

    static final String[] READ_ROLES = {"OWNER", "DIRECTOR", "SECRETARY", "ACCOUNTANT"};

    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess establishmentAccess;
    private final AcademicYearRepository academicYearRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final Clock clock;

    public Overview overview() {
        EstablishmentScope scope = establishmentAccess.scope(READ_ROLES);
        LocalDate today = LocalDate.now(clock.withZone(AcademicSetupRequirements.SCHOOL_ZONE));
        List<AcademicYear> years = establishmentApi.findAll().stream()
                .map(EstablishmentSummary::id)
                .filter(scope::includes)
                .map(id -> homeYear(academicYearRepository.findByEstablishmentIdOrderByStartDateDesc(id), today))
                .flatMap(Optional::stream)
                .toList();
        if (years.isEmpty()) {
            return new Overview(null, 0);
        }
        Set<String> labels = years.stream().map(AcademicYear::getLabel).collect(Collectors.toSet());
        return new Overview(
                labels.size() == 1 ? labels.iterator().next() : null,
                schoolClassRepository.countByAcademicYearIdInAndActiveTrue(
                        years.stream().map(AcademicYear::getId).toList()));
    }

    /**
     * The year containing {@code date}, otherwise the next one to start, otherwise the most recent. Unlike
     * {@link AcademicStructureService#currentYearEntity}, the summer break shows the year being prepared.
     */
    static Optional<AcademicYear> homeYear(List<AcademicYear> years, LocalDate date) {
        return years.stream()
                .filter(year -> !year.getEndDate().isBefore(date))
                .min(Comparator.comparing(AcademicYear::getStartDate))
                .or(() -> years.stream().max(Comparator.comparing(AcademicYear::getStartDate)));
    }
}
