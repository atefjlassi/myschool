package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.AcademicYearRepository;
import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.OfferedLevelRepository;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.EstablishmentScope;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * School year, levels and classes of the caller's establishments: home page (F-102 AC-37), settings cards
 * and wizard summary (F-101 amendment).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AcademicOverviewService {

    /** Current year of one establishment; no year: null label and zeros. */
    public record EstablishmentOverview(
            UUID establishmentId, @Nullable String yearLabel, long offeredLevelCount, long activeClassCount) {}

    /**
     * @param yearLabel null when no establishment has a year, or when their labels differ
     * @param activeClassCount active classes of those years
     */
    public record Overview(
            @Nullable String yearLabel, long activeClassCount, List<EstablishmentOverview> establishments) {}

    static final String[] READ_ROLES = {"OWNER", "DIRECTOR", "SECRETARY", "ACCOUNTANT"};

    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess establishmentAccess;
    private final AcademicYearRepository academicYearRepository;
    private final OfferedLevelRepository offeredLevelRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final Clock clock;

    public Overview overview() {
        EstablishmentScope scope = establishmentAccess.scope(READ_ROLES);
        LocalDate today = LocalDate.now(clock.withZone(AcademicSetupRequirements.SCHOOL_ZONE));
        List<EstablishmentOverview> establishments = establishmentApi.findAll().stream()
                .map(EstablishmentSummary::id)
                .filter(scope::includes)
                .map(id -> establishment(id, today))
                .toList();
        Set<String> labels = establishments.stream()
                .map(EstablishmentOverview::yearLabel)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        return new Overview(
                labels.size() == 1 ? labels.iterator().next() : null,
                establishments.stream()
                        .mapToLong(EstablishmentOverview::activeClassCount)
                        .sum(),
                establishments);
    }

    private EstablishmentOverview establishment(UUID id, LocalDate today) {
        return AcademicStructureService.currentYearEntity(
                        academicYearRepository.findByEstablishmentIdOrderByStartDateDesc(id), today)
                .map(year -> new EstablishmentOverview(
                        id,
                        year.getLabel(),
                        offeredLevels(year),
                        schoolClassRepository.countByAcademicYearIdAndActiveTrue(year.getId())))
                .orElseGet(() -> new EstablishmentOverview(id, null, 0, 0));
    }

    /** A level offered in several sections counts once. */
    private long offeredLevels(AcademicYear year) {
        return offeredLevelRepository.findByAcademicYearIdOrderBySortOrderAscIdAsc(year.getId()).stream()
                .filter(level -> Boolean.TRUE.equals(level.getActive()))
                .map(OfferedLevel::getCatalogLevelId)
                .distinct()
                .count();
    }
}
