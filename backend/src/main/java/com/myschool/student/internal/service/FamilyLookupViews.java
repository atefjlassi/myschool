package com.myschool.student.internal.service;

import com.myschool.api.model.FamilyLookupFamily;
import com.myschool.api.model.FamilyLookupGuardian;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Families found by a phone, as the lookup (F-102 AC-8) and the import (F-109 AC-8) show them: phones and
 * emails only when the family is visible to the caller, children projected (AC-28).
 */
@Component
@RequiredArgsConstructor
class FamilyLookupViews {

    private final StudentAccess access;
    private final StudentViews views;
    private final EnrollmentViews enrollmentViews;
    private final GuardianRepository guardianRepository;
    private final StudentRepository studentRepository;

    Map<UUID, FamilyLookupFamily> families(Collection<UUID> familyIds) {
        if (familyIds.isEmpty()) {
            return Map.of();
        }
        EstablishmentScope readScope = access.readScope();
        var refs = views.establishments();
        Map<UUID, List<Student>> children = studentRepository.findByFamilyIdIn(familyIds).stream()
                .sorted(Comparator.comparing(Student::getCreatedAt).thenComparing(Student::getId))
                .collect(Collectors.groupingBy(Student::getFamilyId));
        Map<UUID, List<Guardian>> guardians = guardianRepository.findByFamilyIdIn(familyIds).stream()
                .sorted(Comparator.comparing(Guardian::isPrimary)
                        .reversed()
                        .thenComparing(Guardian::getCreatedAt)
                        .thenComparing(Guardian::getId))
                .collect(Collectors.groupingBy(Guardian::getFamilyId));
        var enrollments = enrollmentViews.current(children.values().stream()
                .flatMap(List::stream)
                .map(Student::getId)
                .toList());
        Map<UUID, FamilyLookupFamily> result = new HashMap<>();
        for (UUID familyId : familyIds) {
            List<Student> own = children.getOrDefault(familyId, List.of());
            boolean visible = StudentAccess.visible(
                    readScope, own.stream().map(Student::getEstablishmentId).toList());
            result.put(
                    familyId,
                    new FamilyLookupFamily()
                            .id(familyId)
                            .visible(visible)
                            .guardians(guardians.getOrDefault(familyId, List.of()).stream()
                                    .map(guardian -> guardian(guardian, visible))
                                    .toList())
                            .children(own.stream()
                                    .map(child -> StudentProjection.related(child, readScope, refs, enrollments))
                                    .toList()));
        }
        return result;
    }

    private static FamilyLookupGuardian guardian(Guardian guardian, boolean visible) {
        PersonNames names = guardian.getNames();
        return new FamilyLookupGuardian()
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr())
                .relationship(com.myschool.api.model.GuardianRelationship.fromValue(
                        guardian.getRelationship().name()))
                .primary(guardian.isPrimary())
                .phone(visible ? guardian.getPhone() : null)
                .secondPhone(visible ? guardian.getSecondPhone() : null)
                .email(visible ? guardian.getEmail() : null);
    }
}
