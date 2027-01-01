package com.myschool.academic;

import java.math.BigDecimal;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Public view of an active subject of a level (F-201).
 *
 * @param coefficient null when the subject does not count, or is still to complete
 */
public record LevelSubjectRef(
        UUID id,
        UUID offeredLevelId,
        String nameFr,
        String nameAr,
        boolean counted,
        @Nullable BigDecimal coefficient) {}
