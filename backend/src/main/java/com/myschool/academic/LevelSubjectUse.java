package com.myschool.academic;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * SPI: who uses the subjects of a level today (F-201 AC-11, ADR-0031 §6). Academic may not depend on the modules that
 * know; they implement this. Called inside a transaction, for the current tenant.
 */
public interface LevelSubjectUse {

    /** Number of teachers who have each subject of a level today; an id that nobody has may be left out. */
    Map<UUID, Integer> teachersToday(Collection<UUID> levelSubjectIds);
}
