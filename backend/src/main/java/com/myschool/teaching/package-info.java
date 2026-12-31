/**
 * Teaching: which teacher has which class, and what a teacher sees of it (F-111, ADR-0029).
 *
 * <p>Other modules may only use types in this root package or its published events. No module depends on it yet;
 * attendance (F-202) and grading (F-203) will.
 */
@ApplicationModule(
        displayName = "Teaching",
        allowedDependencies = {"academic", "identity", "platform", "student", "shared"})
package com.myschool.teaching;

import org.springframework.modulith.ApplicationModule;
