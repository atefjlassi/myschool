package com.myschool.academic;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Public view of an offered level (a catalog level, with its section if any, offered in a year). */
public record OfferedLevelRef(
        UUID id,
        UUID establishmentId,
        UUID academicYearId,
        UUID catalogLevelId,
        @Nullable UUID catalogSectionId,
        String labelFr,
        String labelAr,
        String shortCode,
        boolean active) {}
