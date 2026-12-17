package com.myschool.platform;

import java.util.List;

/** Setup wizard steps (F-101 design 5), in wizard order. */
public enum SetupStep {
    ORGANIZATION,
    ESTABLISHMENTS,
    ACADEMIC_YEAR,
    LEVELS,
    CLASSES,
    SERVICES,
    DONE;

    /** Steps completed once per establishment, in order. */
    public static final List<SetupStep> ESTABLISHMENT_STEPS = List.of(ACADEMIC_YEAR, LEVELS, CLASSES, SERVICES);

    /** Organization steps (no establishment): {@code ORGANIZATION}, {@code ESTABLISHMENTS}, {@code DONE}. */
    public boolean isOrganizationStep() {
        return switch (this) {
            case ORGANIZATION, ESTABLISHMENTS, DONE -> true;
            case ACADEMIC_YEAR, LEVELS, CLASSES, SERVICES -> false;
        };
    }
}
