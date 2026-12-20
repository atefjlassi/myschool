package com.myschool.student.internal.service;

import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.internal.domain.Family;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import java.util.Collection;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * The one scoped loader of students and families (F-102 design 2, ADR-0014 §1b). The scope is part of the
 * query that loads the record: out of scope, unknown and other-tenant ids all answer {@code 404
 * <entity>.notFound} through the same path. Writes load with the read scope (404), then check the
 * operation's roles on the loaded record ({@code 403 auth.forbidden}).
 *
 * <p>Family scope is derived: visible to organization-wide grants, or when one of its students (archived
 * included) is in the scope. A family with no student is visible to organization-wide grants only.
 */
@Component
@RequiredArgsConstructor
class StudentAccess {

    private final StudentRepository studentRepository;
    private final FamilyRepository familyRepository;
    private final EstablishmentAccess establishmentAccess;
    private final EstablishmentApi establishmentApi;

    EstablishmentScope readScope() {
        return establishmentAccess.scope(StudentRoles.READ);
    }

    EstablishmentScope scope(String... roles) {
        return establishmentAccess.scope(roles);
    }

    boolean can(UUID establishmentId, String... roles) {
        return establishmentAccess.can(establishmentId, roles);
    }

    /** The student in the caller's read scope, else {@code 404 student.notFound}. */
    Student loadReadable(UUID studentId) {
        return find(studentId, readScope())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STUDENT_NOT_FOUND));
    }

    /** {@link #loadReadable}, then {@code 403} unless one of {@code roles} covers its establishment. */
    Student loadWritable(UUID studentId, String... roles) {
        Student student = loadReadable(studentId);
        if (!can(student.getEstablishmentId(), roles)) {
            throw forbidden();
        }
        return student;
    }

    /** The family visible with the caller's read scope, else {@code 404 family.notFound}. */
    Family loadReadableFamily(UUID familyId) {
        return findFamily(familyId, readScope())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FAMILY_NOT_FOUND));
    }

    /** {@link #loadReadableFamily}, then {@code 403} unless it is also visible with {@code roles} (rule 11). */
    Family loadWritableFamily(UUID familyId, String... roles) {
        Family family = loadReadableFamily(familyId);
        if (findFamily(familyId, scope(roles)).isEmpty()) {
            throw forbidden();
        }
        return family;
    }

    /**
     * The family if it exists in the tenant, visible or not: only for adding a sibling (design 2, Gate 2 Q6),
     * whose scope gate is the target establishment.
     */
    Family loadFamilyInTenant(UUID familyId) {
        return familyRepository
                .findInTenant(familyId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FAMILY_NOT_FOUND));
    }

    /** The family if visible with {@code scope} (used for a move target, design 6.7). */
    Optional<Family> findFamily(UUID familyId, EstablishmentScope scope) {
        return switch (scope) {
            case EstablishmentScope.All all -> familyRepository.findInTenant(familyId);
            case EstablishmentScope.Only only ->
                only.establishmentIds().isEmpty()
                        ? Optional.empty()
                        : familyRepository.findVisible(familyId, only.establishmentIds());
        };
    }

    /**
     * An establishment named in a request body (design 2): {@code 403} unless one of {@code roles} covers it,
     * then {@code 400 validation.invalid} on {@code field} if it does not exist in the tenant.
     */
    void requireEstablishment(UUID establishmentId, String field, String... roles) {
        if (!can(establishmentId, roles)) {
            throw forbidden();
        }
        if (!establishmentApi.exists(establishmentId)) {
            throw new FieldValidationException(field, ProblemCodes.VALIDATION_INVALID);
        }
    }

    /** Family visibility rule from its students' establishments (design 2). */
    static boolean visible(EstablishmentScope scope, Collection<UUID> studentEstablishments) {
        return scope instanceof EstablishmentScope.All
                || studentEstablishments.stream().anyMatch(scope::includes);
    }

    static ApiProblemException forbidden() {
        return new ApiProblemException(HttpStatus.FORBIDDEN, ProblemCodes.AUTH_FORBIDDEN, "Out of write scope");
    }

    private Optional<Student> find(UUID studentId, EstablishmentScope scope) {
        return switch (scope) {
            case EstablishmentScope.All all -> studentRepository.findInTenant(studentId);
            case EstablishmentScope.Only only ->
                only.establishmentIds().isEmpty()
                        ? Optional.empty()
                        : studentRepository.findInScope(studentId, only.establishmentIds());
        };
    }
}
