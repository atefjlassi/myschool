/**
 * Shared kernel: base entity, tenant plumbing, errors, audit and technical endpoints. No business logic.
 *
 * <p>Open module: every other module may depend on it.
 */
@ApplicationModule(displayName = "Shared", type = ApplicationModule.Type.OPEN)
package com.myschool.shared;

import org.springframework.modulith.ApplicationModule;
