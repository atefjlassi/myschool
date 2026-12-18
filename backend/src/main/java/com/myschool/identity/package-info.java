/**
 * Identity: users, roles, Keycloak sync, current-user/tenant context.
 *
 * <p>Other modules may only use types in this root package or its published events.
 */
@ApplicationModule(
        displayName = "Identity",
        allowedDependencies = {"platform", "shared"})
package com.myschool.identity;

import org.springframework.modulith.ApplicationModule;
