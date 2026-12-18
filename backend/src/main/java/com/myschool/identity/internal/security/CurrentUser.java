package com.myschool.identity.internal.security;

import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.AccessGrants;
import com.myschool.shared.security.Role;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Principal of an authenticated request after tenant resolution.
 *
 * @param userId our {@code app_user.id}
 * @param subject Keycloak {@code sub} (needed for the Keycloak admin API, never logged with PII)
 * @param tenantId active tenant: the token's {@code tenant_id} claim if the user has an active
 *     membership there, otherwise null
 * @param grants active memberships in {@code tenantId} (empty when no tenant)
 * @param platformAdmin Keycloak realm role {@code PLATFORM_ADMIN}
 */
public record CurrentUser(
        UUID userId, String subject, @Nullable UUID tenantId, Set<AccessGrant> grants, boolean platformAdmin)
        implements AccessGrants {

    public List<Role> roles() {
        return grants.stream()
                .map(AccessGrant::role)
                .distinct()
                .sorted(Comparator.naturalOrder())
                .toList();
    }
}
