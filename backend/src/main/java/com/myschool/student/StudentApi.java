package com.myschool.student;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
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

    /** The same for many students at once, in the order of their ids (F-110). A student who does not exist is left out. */
    void lockStudentsForUpdate(Collection<UUID> studentIds);

    /** Students with an enrollment in the year, ended ones included (F-104). */
    List<EnrolledStudent> enrolledInYear(UUID academicYearId);

    Optional<EnrolledStudent> findEnrolled(UUID studentId, UUID academicYearId);

    /** Those of these students with an enrollment in the year, ended ones included (F-105). */
    List<EnrolledStudent> findEnrolled(Collection<UUID> studentIds, UUID academicYearId);

    /** The placements of a student in a school year, oldest first; none when not enrolled (F-105). */
    List<LevelPeriod> levelsOf(UUID studentId, UUID academicYearId);

    /** Every child of the families of these students, archived ones included (F-104). */
    List<FamilyMember> familyMembersOf(Collection<UUID> studentIds);

    /**
     * Children of the family <strong>for the current caller</strong>, oldest file first; empty when the family is
     * not visible (F-102 rule, ADR-0014 1b).
     */
    Optional<List<VisibleStudent>> visibleFamily(UUID familyId);

    // F-105: names only, never a phone. Read from the database at each call, never from the persistence context: call
    // them again after a lock.

    /** Every child of these families, archived ones included, by matricule. */
    List<FamilyChild> childrenOf(Collection<UUID> familyIds);

    /** These students; one that was deleted is missing. */
    List<FamilyChild> children(Collection<UUID> studentIds);

    /** Guardians of these families, the primary one first. */
    List<FamilyGuardian> guardiansOf(Collection<UUID> familyIds);

    /**
     * Phone (E.164) of the primary guardian of those of these families that the current caller may open ({@link
     * #visibleFamilies}, checked here); a family without a phone is missing (F-106). Personal data: never logged.
     */
    Map<UUID, String> primaryPhones(Collection<UUID> familyIds);

    /** Those of these students that are archived (F-106). */
    Set<UUID> archived(Collection<UUID> studentIds);

    /** Enrollments of these students that have not ended, in every school year and establishment. */
    List<RunningEnrollment> runningEnrollments(Collection<UUID> studentIds);

    /** Those of these families that the current caller may open (F-102 rule, ADR-0014 1b (c)). */
    Set<UUID> visibleFamilies(Collection<UUID> familyIds);

    /**
     * Families by the name of a guardian, or the name or matricule of a student (ADR-0014 1b (h)). Only families with
     * a student in the establishment, plus those given. A student outside both is never compared, so that a search
     * cannot tell that another child exists.
     *
     * @param studentIds students who left the establishment and still have something there
     * @param familyIds families with something there, whatever their students
     */
    FamilySearchPage searchFamilies(
            String q,
            UUID establishmentId,
            Collection<UUID> studentIds,
            Collection<UUID> familyIds,
            int page,
            int size);

    /** Guardians and students by name, students by matricule too, in the whole organization. */
    PeopleSearchResult searchPeople(String q);

    /**
     * Active students now in the class (F-103 AC-7), in no order (F-111). The caller checks who may see them.
     */
    List<ClassPupil> pupilsOfClass(UUID schoolClassId);

    /** Their number; a class without any is missing (F-111). */
    Map<UUID, Long> pupilCounts(Collection<UUID> schoolClassIds);

    /**
     * A name as it is compared: without accents or marks, in lower case, in both scripts (F-102 design 4.4). Never shown.
     */
    String foldName(String name);

    /** E.164 form of a raw phone (same rules as the API, design 4.1), empty when invalid. */
    Optional<String> normalizePhone(String raw);
}
