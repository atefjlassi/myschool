package com.myschool.student;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Public API of the student module for the <strong>current tenant</strong> (Hibernate tenant filter + RLS):
 * another organization's record is never found. No establishment-scope check: callers check scope
 * themselves, as with {@code EstablishmentApi} (F-102 design 1). F-109 entry points (registration from an
 * import, undo) are added with F-109.
 */
public interface StudentApi {

    Optional<StudentRef> findStudent(UUID studentId);

    Optional<FamilyRef> findFamily(UUID familyId);

    /**
     * Locks the student row ({@code SELECT … FOR UPDATE}) until the end of the caller's transaction
     * (required), to serialise per-student rules (F-103 enrollment). False if it does not exist.
     */
    boolean lockStudentForUpdate(UUID studentId);

    /** Students with an enrollment in the year, ended ones included (F-104). */
    List<EnrolledStudent> enrolledInYear(UUID academicYearId);

    Optional<EnrolledStudent> findEnrolled(UUID studentId, UUID academicYearId);

    /** Every child of the families of these students, archived ones included (F-104). */
    List<FamilyMember> familyMembersOf(Collection<UUID> studentIds);

    /**
     * Children of the family <strong>for the current caller</strong>, oldest file first; empty when the family is
     * not visible (F-102 rule, ADR-0014 1b).
     */
    Optional<List<VisibleStudent>> visibleFamily(UUID familyId);

    /** E.164 form of a raw phone (same rules as the API, design 4.1), empty when invalid. */
    Optional<String> normalizePhone(String raw);
}
