package com.myschool.academic;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Public view of a class of an academic year. */
public record ClassRef(
        UUID id,
        UUID establishmentId,
        UUID academicYearId,
        UUID offeredLevelId,
        String name,
        @Nullable Integer capacity,
        boolean active) {}
