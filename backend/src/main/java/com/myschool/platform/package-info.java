/**
 * Platform: tenants (organizations), establishments, subscriptions, platform admin.
 *
 * <p>Other modules may only use types in this root package or its published events.
 */
@ApplicationModule(displayName = "Platform", allowedDependencies = "shared")
package com.myschool.platform;

import org.springframework.modulith.ApplicationModule;
