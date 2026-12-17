package com.myschool.academic;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Public API of academic for later features (F-103 enrollment, F-109 import). Reads the <strong>current
 * tenant</strong> only; callers check the establishment scope themselves.
 */
public interface AcademicStructureApi {

    /**
     * The establishment's year containing {@code date}; otherwise the latest year that started before
     * it; otherwise the earliest future one (F-101 design 6.2).
     */
    Optional<AcademicYearRef> currentYear(UUID establishmentId, LocalDate date);

    /** Offered levels of a year (active and inactive), in catalog order. */
    List<OfferedLevelRef> offeredLevels(UUID academicYearId);

    /** Classes of a year (active and inactive). */
    List<ClassRef> classes(UUID academicYearId);

    Optional<ClassRef> findClass(UUID classId);
}
