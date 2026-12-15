package com.myschool.shared.tenant;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Immutable tenant scope of the current thread (F-002 design section 4.1, F-004 section 4).
 *
 * @param userId our {@code app_user.id}; null only before the user is resolved (or on public paths)
 * @param tenantId active tenant (organization); null when none is active
 * @param platform true only inside {@link TenantContext#runAsPlatform}: RLS bypass + Hibernate root tenant
 * @param platformEntry true inside {@code runAsPlatform} and {@link TenantContext#runAsPlatformInTenant}:
 *     the block runs under platform-admin authority (audit {@code platform_scope}), with or without
 *     the RLS bypass
 */
public record TenantScope(@Nullable UUID userId, @Nullable UUID tenantId, boolean platform, boolean platformEntry) {

    public TenantScope(@Nullable UUID userId, @Nullable UUID tenantId, boolean platform) {
        this(userId, tenantId, platform, platform);
    }

    public static TenantScope user(UUID userId) {
        return new TenantScope(userId, null, false);
    }

    public static TenantScope tenant(UUID userId, UUID tenantId) {
        return new TenantScope(userId, tenantId, false);
    }
}
