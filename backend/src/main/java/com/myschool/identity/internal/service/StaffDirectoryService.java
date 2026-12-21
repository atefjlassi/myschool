package com.myschool.identity.internal.service;

import com.myschool.identity.StaffDirectory;
import com.myschool.identity.StaffMember;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@link StaffDirectory} over {@code membership} + {@code app_user}. The native query filters {@code
 * tenant_id} explicitly (backend rule: the self-read policy also returns the caller's rows in other
 * tenants).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class StaffDirectoryService implements StaffDirectory {

    private static final String QUERY = """
            SELECT u.id, u.display_name, m.role, m.status
              FROM membership m
              JOIN app_user u ON u.id = m.user_id
             WHERE m.tenant_id = :tenantId AND m.user_id IN (:userIds)
            """;

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    @Override
    public Map<UUID, StaffMember> describe(Collection<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        UUID tenantId = tenantContext.requireTenant();
        Map<UUID, String> names = new LinkedHashMap<>();
        Map<UUID, Set<Role>> roles = new HashMap<>();
        jdbcClient
                .sql(QUERY)
                .param("tenantId", tenantId)
                .param("userIds", Set.copyOf(userIds))
                .query(rs -> {
                    UUID userId = rs.getObject("id", UUID.class);
                    names.put(userId, rs.getString("display_name"));
                    Set<Role> userRoles = roles.computeIfAbsent(userId, id -> EnumSet.noneOf(Role.class));
                    Role role = Role.valueOf(rs.getString("role"));
                    if ("ACTIVE".equals(rs.getString("status")) && role.isStaff()) {
                        userRoles.add(role);
                    }
                });
        Map<UUID, StaffMember> members = new LinkedHashMap<>();
        names.forEach((userId, name) -> members.put(userId, new StaffMember(userId, name, roles.get(userId))));
        return members;
    }
}
