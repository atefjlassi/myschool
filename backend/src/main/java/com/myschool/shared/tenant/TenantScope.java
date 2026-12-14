package com.myschool.shared.tenant;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Immutable tenant scope of the current thread (F-002 design section 4.1).
 *
 * @param userId our {@code app_user.id}; null only before the user is resolved
 * @param tenantId active tenant (organization); null when none is active
 * @param platform true only inside {@link TenantContext#runAsPlatform}
 */
public record TenantScope(@Nullable UUID userId, @Nullable UUID tenantId, boolean platform) {

    public static TenantScope user(UUID userId) {
        return new TenantScope(userId, null, false);
    }

    public static TenantScope tenant(UUID userId, UUID tenantId) {
        return new TenantScope(userId, tenantId, false);
    }
}
