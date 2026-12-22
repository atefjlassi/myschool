/**
 * Student: students, guardians, families, matricule numbering, enrollment (F-103).
 *
 * <p>Other modules may only use types in this root package or its published events. Depends on platform
 * (establishments, plan, the {@code ActiveStudentCounts} SPI it implements) and identity (staff display
 * names for the Historique, F-102 design 1).
 */
@ApplicationModule(
        displayName = "Student",
        allowedDependencies = {"academic", "platform", "identity", "shared"})
package com.myschool.student;

import org.springframework.modulith.ApplicationModule;
