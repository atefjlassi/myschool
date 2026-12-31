package com.myschool.academic.internal.service;

import com.myschool.academic.SchoolClassDeactivated;
import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.CatalogLevel;
import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.OfferedLevelRepository;
import com.myschool.academic.internal.domain.SchoolClass;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import com.myschool.academic.internal.service.CatalogService.LevelSection;
import com.myschool.academic.internal.service.CatalogService.LevelView;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Levels and sections offered in a year (F-101 step 4, design 6.3, AC-5, AC-6, AC-8). The bulk save sets
 * the desired selection (last write wins, Gate 2 Q8); copies keep a reference to the catalog entry.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class OfferedLevelService {

    static final String LABEL_SEPARATOR = " — ";
    static final String UNIQUE_PAIR = "uq_offered_level_pair";

    private final OfferedLevelRepository repository;
    private final SchoolClassRepository schoolClassRepository;
    private final YearLookup yearLookup;
    private final ClassOccupancy occupancy;
    private final ApplicationEventPublisher publisher;
    private final CatalogService catalogService;

    /** One selected catalog level with its sections (empty for levels without sections). */
    public record Selection(@Nullable UUID catalogLevelId, List<UUID> catalogSectionIds) {}

    /** Merge-patch of one offered level; null = unchanged. */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class OfferedLevelPatch {
        private Long version;

        /** Properties sent (an explicit null on one of them is a 400). */
        @Builder.Default
        private Set<String> present = Set.of();

        private String labelFr;
        private String labelAr;
        private String shortCode;
        private Boolean active;
    }

    public List<OfferedLevel> list(UUID establishmentId, UUID academicYearId) {
        yearLookup.requireYear(establishmentId, academicYearId);
        return repository.findByAcademicYearIdOrderBySortOrderAscIdAsc(academicYearId);
    }

    /**
     * Desired selection: creates missing copies and deletes unselected ones (409 if they have classes).
     * Pairs already offered are not modified (an inactive one stays inactive: reactivate with PATCH).
     */
    @Transactional
    public List<OfferedLevel> set(UUID establishmentId, UUID academicYearId, List<Selection> selection) {
        AcademicYear year = yearLookup.requireYear(establishmentId, academicYearId);
        CatalogService.Snapshot catalog = catalogService.catalog();
        Map<Pair, LevelCopy> desired = desiredPairs(selection, catalog);

        List<OfferedLevel> existing = repository.findByAcademicYearIdOrderBySortOrderAscIdAsc(academicYearId);
        List<OfferedLevel> removed = new ArrayList<>();
        Set<Pair> present = new HashSet<>();
        for (OfferedLevel level : existing) {
            Pair pair = new Pair(level.getCatalogLevelId(), level.getCatalogSectionId());
            if (desired.containsKey(pair)) {
                present.add(pair); // left untouched: active flag, labels and version are kept
            } else {
                removed.add(level);
            }
        }
        if (!removed.isEmpty()) {
            List<UUID> inUse = schoolClassRepository.offeredLevelsWithClasses(
                    removed.stream().map(OfferedLevel::getId).toList());
            if (!inUse.isEmpty()) {
                throw ApiProblemException.conflict(
                        ProblemCodes.OFFERED_LEVEL_IN_USE,
                        inUse.stream()
                                .map(id ->
                                        new FieldError("offeredLevels[" + id + "]", ProblemCodes.OFFERED_LEVEL_IN_USE))
                                .toList());
            }
            repository.deleteAll(removed);
        }
        desired.forEach((pair, copy) -> {
            if (!present.contains(pair)) {
                repository.save(copy.toEntity(year, catalog.version()));
            }
        });
        try {
            repository.flush();
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_PAIR)) {
                // a concurrent save inserted the same pair: last write wins, this one lost the race
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
            throw DataIntegrity.inUseOr(e, ProblemCodes.OFFERED_LEVEL_IN_USE);
        }
        return repository.findByAcademicYearIdOrderBySortOrderAscIdAsc(academicYearId);
    }

    /**
     * Deactivating cascades to the level's classes and is refused while it has active students (F-103
     * AC-17); reactivating does not cascade.
     */
    @Transactional
    public OfferedLevel update(
            UUID establishmentId, UUID academicYearId, UUID offeredLevelId, OfferedLevelPatch patch) {
        OfferedLevel level = find(establishmentId, academicYearId, offeredLevelId);
        AcademicYearService.checkVersion(level.getVersion(), patch.getVersion());
        if (patch.getPresent().contains("labelFr") || patch.getLabelFr() != null) {
            level.setLabelFr(required("labelFr", patch.getLabelFr()));
        }
        if (patch.getPresent().contains("labelAr") || patch.getLabelAr() != null) {
            level.setLabelAr(required("labelAr", patch.getLabelAr()));
        }
        if (patch.getPresent().contains("shortCode") || patch.getShortCode() != null) {
            level.setShortCode(required("shortCode", patch.getShortCode()));
        }
        if (patch.getPresent().contains("active") && patch.getActive() == null) {
            throw new FieldValidationException("active", ProblemCodes.VALIDATION_REQUIRED);
        }
        if (patch.getActive() != null) {
            boolean deactivating = Boolean.TRUE.equals(level.getActive()) && !patch.getActive();
            level.setActive(patch.getActive());
            if (deactivating) {
                // the level first: same lock order as an enrollment
                repository.saveAndFlush(level);
                List<SchoolClass> classes = schoolClassRepository.findByOfferedLevelId(offeredLevelId).stream()
                        .sorted(Comparator.comparing(SchoolClass::getId))
                        .toList();
                classes.forEach(schoolClass -> schoolClass.setActive(false));
                schoolClassRepository.flush();
                occupancy.requireEmptyLevel(offeredLevelId);
                classes.forEach(schoolClass -> publisher.publishEvent(new SchoolClassDeactivated(schoolClass.getId())));
            }
        }
        return repository.saveAndFlush(level);
    }

    @Transactional
    public void delete(UUID establishmentId, UUID academicYearId, UUID offeredLevelId, Long version) {
        OfferedLevel level = find(establishmentId, academicYearId, offeredLevelId);
        AcademicYearService.checkVersion(level.getVersion(), version);
        try {
            repository.delete(level);
            repository.flush();
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.inUseOr(e, ProblemCodes.OFFERED_LEVEL_IN_USE);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private OfferedLevel find(UUID establishmentId, UUID academicYearId, UUID offeredLevelId) {
        yearLookup.requireYear(establishmentId, academicYearId);
        return repository
                .findByIdAndAcademicYearId(offeredLevelId, academicYearId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.OFFERED_LEVEL_NOT_FOUND));
    }

    /** AC-5 / AC-6 validation of the selection; field errors on {@code levels[i]}. */
    static Map<Pair, LevelCopy> desiredPairs(List<Selection> selection, CatalogService.Snapshot catalog) {
        Map<Pair, LevelCopy> desired = new LinkedHashMap<>();
        List<FieldError> errors = new ArrayList<>();
        for (int i = 0; i < selection.size(); i++) {
            Selection item = selection.get(i);
            String field = "levels[" + i + "]";
            LevelView level = item == null || item.catalogLevelId() == null
                    ? null
                    : catalog.levelsById().get(item.catalogLevelId());
            if (level == null) {
                errors.add(new FieldError(field, ProblemCodes.CATALOG_UNKNOWN_LEVEL));
                continue;
            }
            Set<UUID> sectionIds =
                    new LinkedHashSet<>(item.catalogSectionIds() == null ? List.of() : item.catalogSectionIds());
            sectionIds.remove(null);
            if (level.level().getSectionMode() == CatalogLevel.SectionMode.NONE) {
                if (!sectionIds.isEmpty()) {
                    errors.add(new FieldError(field, ProblemCodes.OFFERED_LEVEL_SECTION_NOT_ALLOWED));
                    continue;
                }
                desired.put(new Pair(level.level().getId(), null), new LevelCopy(level, null));
                continue;
            }
            if (sectionIds.isEmpty()) {
                errors.add(new FieldError(field, ProblemCodes.OFFERED_LEVEL_SECTION_REQUIRED));
                continue;
            }
            boolean allowed = true;
            List<LevelCopy> copies = new ArrayList<>();
            for (UUID sectionId : sectionIds) {
                Optional<LevelSection> section = level.sections().stream()
                        .filter(s -> s.section().getId().equals(sectionId))
                        .findFirst();
                if (section.isEmpty()) {
                    allowed = false;
                    break;
                }
                copies.add(new LevelCopy(level, section.get()));
            }
            if (!allowed) {
                errors.add(new FieldError(field, ProblemCodes.OFFERED_LEVEL_SECTION_NOT_ALLOWED));
                continue;
            }
            copies.forEach(copy -> desired.put(
                    new Pair(level.level().getId(), copy.section().section().getId()), copy));
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
        return desired;
    }

    private static String required(String field, @Nullable String value) {
        String trimmed = value == null ? "" : value.strip();
        if (trimmed.isEmpty()) {
            throw new FieldValidationException(field, ProblemCodes.VALIDATION_REQUIRED);
        }
        return trimmed;
    }

    record Pair(UUID levelId, @Nullable UUID sectionId) {}

    /** How a catalog level (+ section) is copied into an offered level (design 3.5). */
    record LevelCopy(LevelView level, @Nullable LevelSection section) {

        OfferedLevel toEntity(AcademicYear year, short catalogVersion) {
            CatalogLevel catalogLevel = level.level();
            return OfferedLevel.builder()
                    .establishmentId(year.getEstablishmentId())
                    .academicYearId(year.getId())
                    .catalogLevelId(catalogLevel.getId())
                    .catalogSectionId(section == null ? null : section.section().getId())
                    .catalogVersion(catalogVersion)
                    .labelFr(catalogLevel.getLabelFr()
                            + (section == null
                                    ? ""
                                    : LABEL_SEPARATOR + section.section().getLabelFr()))
                    .labelAr(catalogLevel.getLabelAr()
                            + (section == null
                                    ? ""
                                    : LABEL_SEPARATOR + section.section().getLabelAr()))
                    .shortCode(catalogLevel.getShortCode()
                            + (section == null ? "" : section.section().getShortCode()))
                    .sortOrder(catalogLevel.getSortOrder() * 100 + (section == null ? 0 : section.sortOrder()))
                    .active(true)
                    .build();
        }
    }
}
