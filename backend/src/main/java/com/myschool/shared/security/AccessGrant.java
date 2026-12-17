package com.myschool.shared.security;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * An active membership as an authorization grant (ADR-0014): a role in the active tenant, for one
 * establishment or, when {@code establishmentId} is null, for all establishments of the organization.
 */
public record AccessGrant(Role role, @Nullable UUID establishmentId) {

    /** True if this grant covers {@code establishment} (organization-wide grants cover every one). */
    public boolean covers(UUID establishment) {
        return establishmentId == null || establishmentId.equals(establishment);
    }
}
