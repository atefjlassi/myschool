package com.myschool.shared.tenant.internal;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.tenant.TenantScope;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.hibernate.cfg.MultiTenancySettings;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class TenantIdentifierResolverTest {

    private final TenantIdentifierResolver resolver = new TenantIdentifierResolver();

    @AfterEach
    void tearDown() {
        TenantContextHolder.clear();
    }

    // fail closed: no scope -> sentinel that matches nothing
    @Test
    void resolve_noScope_returnsNoTenant() {
        assertThat(resolver.resolveCurrentTenantIdentifier()).isEqualTo(TenantContext.NO_TENANT);
    }

    @Test
    void resolve_userWithoutTenant_returnsNoTenant() {
        TenantContextHolder.bind(TenantScope.user(UUID.randomUUID()));

        assertThat(resolver.resolveCurrentTenantIdentifier()).isEqualTo(TenantContext.NO_TENANT);
    }

    // AC-1: the bound tenant (from the JWT claim)
    @Test
    void resolve_tenantBound_returnsTenant() {
        UUID tenant = UUID.randomUUID();
        TenantContextHolder.bind(TenantScope.tenant(UUID.randomUUID(), tenant));

        assertThat(resolver.resolveCurrentTenantIdentifier()).isEqualTo(tenant);
        assertThat(resolver.isRoot(tenant)).isFalse();
    }

    // AC-5: platform scope -> root tenant, Hibernate skips the restriction
    @Test
    void resolve_platformScope_returnsRoot() {
        TenantContextHolder.bind(new TenantScope(UUID.randomUUID(), null, true));

        assertThat(resolver.resolveCurrentTenantIdentifier()).isEqualTo(TenantContext.ROOT);
        assertThat(resolver.isRoot(TenantContext.ROOT)).isTrue();
        assertThat(resolver.isRoot(TenantContext.NO_TENANT)).isFalse();
    }

    @Test
    void customize_hibernateProperties_registersResolver() {
        Map<String, Object> properties = new HashMap<>();

        resolver.customize(properties);

        assertThat(properties).containsEntry(MultiTenancySettings.MULTI_TENANT_IDENTIFIER_RESOLVER, resolver);
        assertThat(resolver.validateExistingCurrentSessions()).isFalse();
    }
}
