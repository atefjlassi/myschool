package com.myschool.shared.tenant;

import com.myschool.shared.domain.AuditedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.TenantId;

/**
 * Base of every tenant-owned entity (AC-1, ADR-0002). {@code tenantId} is set by Hibernate from the
 * current tenant on persist (never by application code) and every HQL/criteria query is restricted to
 * it. The table must also have RLS with the {@code tenant_isolation} policy (ADR-0009).
 */
@Getter
@NoArgsConstructor
@MappedSuperclass
public abstract class TenantAwareEntity extends AuditedEntity {

    @TenantId
    @Column(name = "tenant_id", nullable = false, updatable = false)
    private UUID tenantId;
}
