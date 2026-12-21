package com.myschool.student;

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

    /** E.164 form of a raw phone (same rules as the API, design 4.1), empty when invalid. */
    Optional<String> normalizePhone(String raw);
}
