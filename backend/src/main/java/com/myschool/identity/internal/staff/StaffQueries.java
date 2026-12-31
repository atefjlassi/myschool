package com.myschool.identity.internal.staff;

import com.myschool.identity.internal.domain.MembershipStatus;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import java.sql.Types;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * SQL reads of the staff. {@code app_user} has no row-level security: each query starts from {@code membership} with
 * an explicit {@code tenant_id} (the self-read policy also returns the caller's rows in other organizations).
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class StaffQueries {

    private static final String ROWS = """
            SELECT m.id, m.user_id, m.role, m.establishment_id, m.status, m.created_at, m.updated_at, m.version,
                   u.email, u.display_name, u.keycloak_sub
              FROM membership m
              JOIN app_user u ON u.id = m.user_id
             WHERE m.tenant_id = :tenantId
               AND m.role IN ('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')
            """;

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    /** One access of one person, active or stopped. Name and e-mail are personal data: not in {@link #toString()}. */
    record Row(
            UUID id,
            UUID userId,
            AccessGrant grant,
            boolean active,
            Instant createdAt,
            Instant updatedAt,
            long version,
            @Nullable String email,
            @Nullable String displayName) {

        @Override
        public String toString() {
            return "Row[id=" + id + ", active=" + active + "]";
        }
    }

    /** Accesses of the office staff, or of one person. Teachers, parents and students are never read. */
    List<Row> rows(@Nullable UUID userId) {
        return jdbcClient
                .sql(ROWS + (userId == null ? "" : " AND m.user_id = :userId"))
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", userId, Types.OTHER)
                .query((rs, n) -> new Row(
                        rs.getObject("id", UUID.class),
                        rs.getObject("user_id", UUID.class),
                        new AccessGrant(
                                Role.valueOf(rs.getString("role")), rs.getObject("establishment_id", UUID.class)),
                        MembershipStatus.ACTIVE.name().equals(rs.getString("status")),
                        rs.getTimestamp("created_at").toInstant(),
                        rs.getTimestamp("updated_at").toInstant(),
                        rs.getLong("version"),
                        rs.getString("email"),
                        typedName(rs.getString("display_name"), rs.getString("email"), rs.getString("keycloak_sub"))))
                .list();
    }

    /** Has a person with this e-mail already this role here, in this place or in all the schools? */
    public boolean emailHasAccess(String email, Role role, @Nullable UUID establishmentId) {
        return jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM membership m JOIN app_user u ON u.id = m.user_id"
                        + " WHERE m.tenant_id = :tenantId AND m.status = 'ACTIVE' AND m.role = :role"
                        + " AND (m.establishment_id IS NULL OR m.establishment_id = :establishmentId)"
                        + " AND lower(u.email) = :email)")
                .param("tenantId", tenantContext.requireTenant())
                .param("role", role.name())
                .param("establishmentId", establishmentId, Types.OTHER)
                .param("email", email)
                .query(Boolean.class)
                .single();
    }

    /** Is this the e-mail of {@code userId}, who has an access in this organization? */
    public boolean isEmailOf(UUID userId, String email) {
        return jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM membership m JOIN app_user u ON u.id = m.user_id"
                        + " WHERE m.tenant_id = :tenantId AND m.user_id = :userId AND lower(u.email) = :email)")
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", userId)
                .param("email", email)
                .query(Boolean.class)
                .single();
    }

    /**
     * Locks every membership of a person here, in id order, until the end of the transaction: two changes on one person
     * wait for each other. Read the rows again after it: a row added while waiting is not in this answer.
     */
    void lockPerson(UUID userId) {
        jdbcClient
                .sql("SELECT id FROM membership WHERE tenant_id = :tenantId AND user_id = :userId ORDER BY id"
                        + " FOR UPDATE")
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", userId)
                .query(UUID.class)
                .list();
    }

    /** Without a typed name, {@code display_name} holds the user name (the e-mail) or the Keycloak id. */
    static @Nullable String typedName(String displayName, @Nullable String email, String subject) {
        boolean generated =
                displayName.equalsIgnoreCase(email) || displayName.equals(subject) || displayName.contains("@");
        return generated ? null : displayName;
    }
}
