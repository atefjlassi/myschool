package com.myschool.academic;

import java.util.UUID;

/**
 * SPI (F-103 AC-17): active students now enrolled in a class or at a level, in the current tenant.
 * Implemented by the student module, so that academic does not depend on it.
 */
public interface ClassStudents {

    long activeInClass(UUID schoolClassId);

    /** With or without a class. */
    long activeAtLevel(UUID offeredLevelId);
}
