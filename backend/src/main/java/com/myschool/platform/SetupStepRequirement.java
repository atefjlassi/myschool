package com.myschool.platform;

import java.util.UUID;

/**
 * SPI (F-101 design 1): what must exist before an establishment step may be marked completed, in the
 * current tenant. Implemented by the modules owning the data (academic for {@code ACADEMIC_YEAR},
 * {@code LEVELS}, {@code CLASSES}), so platform does not depend on them. A step without an
 * implementation is always satisfiable.
 */
public interface SetupStepRequirement {

    SetupStep step();

    boolean isSatisfied(UUID establishmentId);
}
