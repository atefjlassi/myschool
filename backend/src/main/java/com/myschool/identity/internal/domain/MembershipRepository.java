package com.myschool.identity.internal.domain;

import com.myschool.shared.security.Role;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-scoped (Hibernate {@code @TenantId} + RLS): only sees the current tenant's memberships. */
public interface MembershipRepository extends JpaRepository<Membership, UUID> {

    List<Membership> findByUserId(UUID userId);

    /** The organization-wide membership of {@code userId} with {@code role} in the current tenant. */
    Optional<Membership> findByUserIdAndRoleAndEstablishmentIdIsNull(UUID userId, Role role);
}
