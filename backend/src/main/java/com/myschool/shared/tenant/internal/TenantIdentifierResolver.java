package com.myschool.shared.tenant.internal;

import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.tenant.TenantScope;
import java.util.Map;
import java.util.UUID;
import org.hibernate.cfg.MultiTenancySettings;
import org.hibernate.context.spi.CurrentTenantIdentifierResolver;
import org.springframework.boot.hibernate.autoconfigure.HibernatePropertiesCustomizer;
import org.springframework.stereotype.Component;

/**
 * Hibernate {@code @TenantId} resolver (F-002 design section 4.2): the bound tenant; {@link
 * TenantContext#ROOT} inside {@code runAsPlatform} (tenant restriction skipped); otherwise {@link
 * TenantContext#NO_TENANT}, which matches nothing (fail closed).
 */
@Component
class TenantIdentifierResolver implements CurrentTenantIdentifierResolver<UUID>, HibernatePropertiesCustomizer {

    @Override
    public UUID resolveCurrentTenantIdentifier() {
        TenantScope scope = TenantContextHolder.get();
        if (scope == null) {
            return TenantContext.NO_TENANT;
        }
        if (scope.platform()) {
            return TenantContext.ROOT;
        }
        return scope.tenantId() != null ? scope.tenantId() : TenantContext.NO_TENANT;
    }

    @Override
    public boolean isRoot(UUID tenantId) {
        return TenantContext.ROOT.equals(tenantId);
    }

    /** Every transaction opens its own session; open-in-view is off. */
    @Override
    public boolean validateExistingCurrentSessions() {
        return false;
    }

    @Override
    public void customize(Map<String, Object> hibernateProperties) {
        hibernateProperties.put(MultiTenancySettings.MULTI_TENANT_IDENTIFIER_RESOLVER, this);
    }
}
