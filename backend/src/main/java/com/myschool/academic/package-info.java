/**
 * Academic: academic years, terms, cycles, levels, sections, classes, subjects, coefficients.
 *
 * <p>Other modules may only use types in this root package or its published events.
 */
@ApplicationModule(
        displayName = "Academic",
        allowedDependencies = {"platform", "shared"})
package com.myschool.academic;

import org.springframework.modulith.ApplicationModule;
