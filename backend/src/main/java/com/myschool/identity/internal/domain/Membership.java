package com.myschool.identity.internal.domain;

import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A user's role in a tenant (organization), optionally limited to one establishment ({@code null} =
 * all). Tenant-owned, RLS-protected ({@code tenant_isolation} + read-only {@code
 * membership_self_read}).
 */
@Entity
@Table(name = "membership")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Membership extends TenantAwareEntity {

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 20)
    private Role role;

    /** {@code null} = all establishments of the organization; otherwise composite FK to establishment (F-101). */
    @Column(name = "establishment_id")
    private UUID establishmentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private MembershipStatus status;
}
