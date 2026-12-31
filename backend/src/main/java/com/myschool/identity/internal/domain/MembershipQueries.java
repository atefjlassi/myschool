package com.myschool.identity.internal.domain;

import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * The current user's own memberships across tenants. Native SQL on purpose: the Hibernate tenant
 * restriction would limit it to the active tenant; PostgreSQL's read-only {@code
 * membership_self_read} policy ({@code user_id = app.user_id}) is what allows and limits it
 * (ADR-0009 section 4). Every query also filters {@code user_id} explicitly.
 */
@Repository
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class MembershipQueries {

    private final JdbcClient jdbcClient;

    /** Active memberships of {@code userId} in {@code tenantId}. */
    public Set<AccessGrant> activeGrants(UUID userId, UUID tenantId) {
        return jdbcClient
                .sql("SELECT role, establishment_id FROM membership"
                        + " WHERE user_id = :userId AND tenant_id = :tenantId AND status = 'ACTIVE'")
                .param("userId", userId)
                .param("tenantId", tenantId)
                .query((rs, n) -> new AccessGrant(
                        Role.valueOf(rs.getString("role")), rs.getObject("establishment_id", UUID.class)))
                .set();
    }

    /** Tenants (organizations) where {@code userId} has at least one active membership. */
    public Set<UUID> activeTenantIds(UUID userId) {
        List<UUID> ids = jdbcClient
                .sql("SELECT DISTINCT tenant_id FROM membership WHERE user_id = :userId AND status = 'ACTIVE'")
                .param("userId", userId)
                .query(UUID.class)
                .list();
        return ids.stream().collect(Collectors.toUnmodifiableSet());
    }

    /** Had this user a membership somewhere, active or stopped? (F-107 AC-23) */
    public boolean hasAnyMembership(UUID userId) {
        return jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM membership WHERE user_id = :userId)")
                .param("userId", userId)
                .query(Boolean.class)
                .single();
    }

    public boolean hasActiveMembership(UUID userId, UUID tenantId) {
        return !activeGrants(userId, tenantId).isEmpty();
    }
}
