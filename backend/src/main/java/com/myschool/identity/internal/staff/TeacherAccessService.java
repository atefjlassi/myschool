package com.myschool.identity.internal.staff;

import com.myschool.identity.TeacherAccesses;
import com.myschool.shared.tenant.TenantContext;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@link TeacherAccesses} over {@code membership}. Each query filters {@code tenant_id}: the self-read policy also
 * returns the caller's rows in other organizations.
 */
@Service
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
class TeacherAccessService implements TeacherAccesses {

    private final StaffQueries staffQueries;
    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    @Override
    public boolean teachesIn(UUID userId, UUID establishmentId) {
        return jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM membership WHERE tenant_id = :tenantId AND user_id = :userId"
                        + " AND role = 'TEACHER' AND status = 'ACTIVE' AND establishment_id = :establishmentId)")
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", userId)
                .param("establishmentId", establishmentId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public boolean lockTeachesIn(UUID userId, UUID establishmentId) {
        staffQueries.lockPerson(userId);
        return teachesIn(userId, establishmentId);
    }

    @Override
    public Map<UUID, Contact> contacts(Collection<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, Contact> contacts = new HashMap<>();
        jdbcClient
                .sql("SELECT DISTINCT u.id, u.email, u.display_name, u.keycloak_sub FROM membership m"
                        + " JOIN app_user u ON u.id = m.user_id"
                        + " WHERE m.tenant_id = :tenantId AND m.role = 'TEACHER' AND m.user_id IN (:userIds)")
                .param("tenantId", tenantContext.requireTenant())
                .param("userIds", Set.copyOf(userIds))
                .query(rs -> {
                    String email = rs.getString("email");
                    contacts.put(
                            rs.getObject("id", UUID.class),
                            new Contact(
                                    StaffQueries.typedName(
                                            rs.getString("display_name"), email, rs.getString("keycloak_sub")),
                                    email));
                });
        return contacts;
    }
}
