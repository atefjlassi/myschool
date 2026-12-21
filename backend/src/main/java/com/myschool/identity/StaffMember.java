package com.myschool.identity;

import com.myschool.shared.security.Role;
import java.util.Set;
import java.util.UUID;

/**
 * A user known to the current tenant (F-102). {@code roles}: the <strong>current</strong> active staff
 * roles in the tenant (Gate 2 Q3), empty when every membership was revoked.
 */
public record StaffMember(UUID userId, String displayName, Set<Role> roles) {

    public StaffMember {
        roles = Set.copyOf(roles);
    }
}
