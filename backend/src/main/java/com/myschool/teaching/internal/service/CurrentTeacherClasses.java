package com.myschool.teaching.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.teaching.internal.domain.TeacherClass;
import com.myschool.teaching.internal.domain.TeacherClassRepository;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The one place that says which classes a teacher has now in a school (ADR-0029 §2): an open link to an active class
 * of the current year. The caller has checked the TEACHER access of the person in this school.
 */
@Component
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
class CurrentTeacherClasses {

    private final TeacherClassRepository repository;
    private final AcademicStructureApi academic;
    private final TeacherClassLinks links;

    record Held(TeacherClass link, ClassRef schoolClass, OfferedLevelRef level) {}

    Optional<AcademicYearRef> currentYear(UUID establishmentId) {
        return academic.currentYear(establishmentId, links.today());
    }

    boolean isOpen(AcademicYearRef year) {
        return !year.endDate().isBefore(links.today());
    }

    /** By level in catalog order, then name. */
    List<Held> of(UUID userId, AcademicYearRef year) {
        List<TeacherClass> open = repository.findByUserIdAndToDateIsNull(userId).stream()
                .filter(link -> link.getAcademicYearId().equals(year.id()))
                .toList();
        if (open.isEmpty()) {
            return List.of();
        }
        Map<UUID, OfferedLevelRef> levels = academic.offeredLevels(year.id()).stream()
                .collect(Collectors.toMap(OfferedLevelRef::id, Function.identity(), (a, b) -> a, LinkedHashMap::new));
        List<UUID> order = List.copyOf(levels.keySet());
        Map<UUID, ClassRef> classes =
                academic
                        .findClasses(open.stream()
                                .map(TeacherClass::getSchoolClassId)
                                .toList())
                        .stream()
                        .filter(ClassRef::active)
                        .collect(Collectors.toMap(ClassRef::id, Function.identity()));
        return open.stream()
                .filter(link -> classes.containsKey(link.getSchoolClassId()))
                .map(link -> {
                    ClassRef schoolClass = classes.get(link.getSchoolClassId());
                    return new Held(link, schoolClass, levels.get(schoolClass.offeredLevelId()));
                })
                .sorted(Comparator.comparingInt(
                                (Held held) -> order.indexOf(held.level().id()))
                        .thenComparing(held -> held.schoolClass().name().toLowerCase(Locale.ROOT)))
                .toList();
    }
}
