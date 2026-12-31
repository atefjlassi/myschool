package com.myschool.academic.internal.service;

import com.myschool.academic.SchoolClassDeactivated;
import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.OfferedLevelRepository;
import com.myschool.academic.internal.domain.SchoolClass;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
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
 * Classes of a year (F-101 step 5, design 6.4, AC-7, AC-8). Batch creation is atomic; names are unique
 * per year, case-insensitively, inactive classes included (the unique index is the race backstop).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SchoolClassService {

    static final int MAX_CLASSES_PER_YEAR = 300;
    static final int MAX_NAME_LENGTH = 30;
    static final Pattern NAME = Pattern.compile("^[\\p{L}\\p{N} ._/-]+$");
    static final Pattern WHITESPACE = Pattern.compile("\\s+");
    static final String UNIQUE_NAME = "uq_school_class_year_name";

    private final SchoolClassRepository repository;
    private final OfferedLevelRepository offeredLevelRepository;
    private final YearLookup yearLookup;
    private final ClassOccupancy occupancy;
    private final ApplicationEventPublisher publisher;

    /** One class of a batch. */
    public record NewClass(
            @Nullable UUID offeredLevelId,
            @Nullable String name,
            @Nullable Integer capacity) {}

    /** Merge-patch of a class; {@code capacity} is applied when {@code capacityPresent}. */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SchoolClassPatch {
        private Long version;
        private String name;
        private boolean namePresent;
        private boolean activePresent;
        private boolean capacityPresent;
        private Integer capacity;
        private Boolean active;
    }

    /** Classes by offered level order, then name. */
    public List<SchoolClass> list(UUID establishmentId, UUID academicYearId) {
        yearLookup.requireYear(establishmentId, academicYearId);
        Map<UUID, Integer> levelOrder =
                offeredLevelRepository.findByAcademicYearIdOrderBySortOrderAscIdAsc(academicYearId).stream()
                        .collect(Collectors.toMap(OfferedLevel::getId, OfferedLevel::getSortOrder));
        return repository.findByAcademicYearId(academicYearId).stream()
                .sorted(Comparator.comparing((SchoolClass c) -> levelOrder.getOrDefault(c.getOfferedLevelId(), 0))
                        .thenComparing(c -> c.getName().toLowerCase(Locale.ROOT)))
                .toList();
    }

    @Transactional
    public List<SchoolClass> create(UUID establishmentId, UUID academicYearId, List<NewClass> classes) {
        AcademicYear year = yearLookup.requireYear(establishmentId, academicYearId);
        Map<UUID, OfferedLevel> levels =
                offeredLevelRepository.findByAcademicYearIdOrderBySortOrderAscIdAsc(academicYearId).stream()
                        .collect(Collectors.toMap(OfferedLevel::getId, Function.identity()));

        List<FieldError> errors = new ArrayList<>();
        List<String> names = new ArrayList<>();
        for (int i = 0; i < classes.size(); i++) {
            NewClass item = classes.get(i);
            String path = "classes[" + i + "]";
            String name = normalise(item == null ? null : item.name());
            String nameCode = nameError(name);
            if (nameCode != null) {
                errors.add(new FieldError(path + ".name", nameCode));
            }
            names.add(name);
            OfferedLevel level =
                    item == null || item.offeredLevelId() == null ? null : levels.get(item.offeredLevelId());
            if (level == null || !Boolean.TRUE.equals(level.getActive())) {
                errors.add(new FieldError(path + ".offeredLevelId", ProblemCodes.CLASS_OFFERED_LEVEL_INVALID));
            }
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
        if (repository.countByAcademicYearId(academicYearId) + classes.size() > MAX_CLASSES_PER_YEAR) {
            throw ApiProblemException.conflict(ProblemCodes.COLLECTION_LIMIT_EXCEEDED);
        }
        Set<String> taken = repository.findByAcademicYearId(academicYearId).stream()
                .map(c -> key(c.getName()))
                .collect(Collectors.toCollection(HashSet::new));
        List<FieldError> duplicates = new ArrayList<>();
        for (int i = 0; i < names.size(); i++) {
            if (!taken.add(key(names.get(i)))) {
                duplicates.add(new FieldError("classes[" + i + "].name", ProblemCodes.CLASS_DUPLICATE_NAME));
            }
        }
        if (!duplicates.isEmpty()) {
            throw ApiProblemException.conflict(ProblemCodes.CLASS_DUPLICATE_NAME, duplicates);
        }
        List<SchoolClass> created = new ArrayList<>();
        for (int i = 0; i < classes.size(); i++) {
            NewClass item = classes.get(i);
            created.add(SchoolClass.builder()
                    .establishmentId(year.getEstablishmentId())
                    .academicYearId(academicYearId)
                    .offeredLevelId(item.offeredLevelId())
                    .name(names.get(i))
                    .capacity(item.capacity() == null ? null : item.capacity().shortValue())
                    .active(true)
                    .build());
        }
        List<SchoolClass> saved = repository.saveAll(created);
        flushMappingDuplicates();
        return saved;
    }

    @Transactional
    public SchoolClass update(UUID establishmentId, UUID academicYearId, UUID schoolClassId, SchoolClassPatch patch) {
        SchoolClass schoolClass = find(establishmentId, academicYearId, schoolClassId);
        AcademicYearService.checkVersion(schoolClass.getVersion(), patch.getVersion());
        if (patch.isNamePresent() && patch.getName() == null) {
            throw new FieldValidationException("name", ProblemCodes.VALIDATION_REQUIRED);
        }
        if (patch.isActivePresent() && patch.getActive() == null) {
            throw new FieldValidationException("active", ProblemCodes.VALIDATION_REQUIRED);
        }
        if (patch.getName() != null) {
            String name = normalise(patch.getName());
            String nameCode = nameError(name);
            if (nameCode != null) {
                throw new FieldValidationException("name", nameCode);
            }
            boolean duplicate = repository.findByAcademicYearId(academicYearId).stream()
                    .anyMatch(other -> !other.getId().equals(schoolClassId)
                            && key(other.getName()).equals(key(name)));
            if (duplicate) {
                throw ApiProblemException.conflict(
                        ProblemCodes.CLASS_DUPLICATE_NAME,
                        List.of(new FieldError("name", ProblemCodes.CLASS_DUPLICATE_NAME)));
            }
            schoolClass.setName(name);
        }
        if (patch.isCapacityPresent()) {
            schoolClass.setCapacity(
                    patch.getCapacity() == null ? null : patch.getCapacity().shortValue());
        }
        if (patch.getActive() != null) {
            boolean reactivating = patch.getActive() && !Boolean.TRUE.equals(schoolClass.getActive());
            if (reactivating
                    && offeredLevelRepository
                            .findByIdAndAcademicYearId(schoolClass.getOfferedLevelId(), academicYearId)
                            .map(level -> !Boolean.TRUE.equals(level.getActive()))
                            .orElse(true)) {
                // a class cannot be active under an inactive offered level (reactivate the level first)
                throw new FieldValidationException("active", ProblemCodes.CLASS_OFFERED_LEVEL_INVALID);
            }
            schoolClass.setActive(patch.getActive());
        }
        repository.save(schoolClass);
        flushMappingDuplicates();
        if (Boolean.FALSE.equals(patch.getActive())) {
            occupancy.requireEmptyClass(schoolClassId);
            publisher.publishEvent(new SchoolClassDeactivated(schoolClassId));
        }
        return schoolClass;
    }

    /** {@code 409 class.inUse} once something (F-103 enrollment, F-111 teacher) references the class. */
    @Transactional
    public void delete(UUID establishmentId, UUID academicYearId, UUID schoolClassId, Long version) {
        SchoolClass schoolClass = find(establishmentId, academicYearId, schoolClassId);
        AcademicYearService.checkVersion(schoolClass.getVersion(), version);
        try {
            repository.delete(schoolClass);
            repository.flush();
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.inUseOr(e, ProblemCodes.CLASS_IN_USE);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private SchoolClass find(UUID establishmentId, UUID academicYearId, UUID schoolClassId) {
        yearLookup.requireYear(establishmentId, academicYearId);
        return repository
                .findByIdAndAcademicYearId(schoolClassId, academicYearId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND));
    }

    private void flushMappingDuplicates() {
        try {
            repository.flush();
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_NAME)) {
                throw ApiProblemException.conflict(ProblemCodes.CLASS_DUPLICATE_NAME);
            }
            throw e;
        }
    }

    /** Trimmed, inner whitespace collapsed to one space; null stays null. */
    static @Nullable String normalise(@Nullable String name) {
        return name == null ? null : WHITESPACE.matcher(name.strip()).replaceAll(" ");
    }

    /** Field code of an invalid normalised name, or null. */
    static @Nullable String nameError(@Nullable String name) {
        if (name == null || name.isEmpty()) {
            return ProblemCodes.VALIDATION_REQUIRED;
        }
        if (name.length() > MAX_NAME_LENGTH) {
            return ProblemCodes.VALIDATION_TOO_LONG;
        }
        if (!NAME.matcher(name).matches()) {
            return ProblemCodes.VALIDATION_FORMAT;
        }
        return null;
    }

    static String key(String name) {
        return name.toLowerCase(Locale.ROOT);
    }
}
