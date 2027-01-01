package com.myschool.academic;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Public API of academic for later features (F-103 enrollment, F-109 import). Reads the <strong>current
 * tenant</strong> only; callers check the establishment scope themselves.
 */
public interface AcademicStructureApi {

    /**
     * The establishment's year containing {@code date}; otherwise the next one to start; otherwise the
     * most recent (F-101 AC-13).
     */
    Optional<AcademicYearRef> currentYear(UUID establishmentId, LocalDate date);

    /** Offered levels of a year (active and inactive), in catalog order. */
    List<OfferedLevelRef> offeredLevels(UUID academicYearId);

    /** Classes of a year (active and inactive). */
    List<ClassRef> classes(UUID academicYearId);

    Optional<ClassRef> findClass(UUID classId);

    Optional<AcademicYearRef> findYear(UUID academicYearId);

    /** Terms of a year, in order; empty if the year does not exist (F-104). */
    List<TermRef> terms(UUID academicYearId);

    /** Years of an establishment, most recent first. */
    List<AcademicYearRef> years(UUID establishmentId);

    List<OfferedLevelRef> findOfferedLevels(Collection<UUID> offeredLevelIds);

    List<ClassRef> findClasses(Collection<UUID> classIds);

    /**
     * The level, share-locked until the end of the caller's transaction (required): it cannot be deactivated
     * while a student is being enrolled at it (F-103). Lock levels before classes.
     */
    Optional<OfferedLevelRef> lockOfferedLevel(UUID offeredLevelId);

    /**
     * The class, locked until the end of the caller's transaction (required): one enrollment at a time in a
     * class, so that its number of students is exact (F-103).
     */
    Optional<ClassRef> lockClass(UUID classId);

    /** Active subjects of these levels, in the order of the report card within each level (F-201). */
    List<LevelSubjectRef> levelSubjects(Collection<UUID> offeredLevelIds);
}
