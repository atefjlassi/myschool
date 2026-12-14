package com.myschool.identity.internal.domain;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-scoped (Hibernate {@code @TenantId} + RLS): only sees the current tenant's memberships. */
public interface MembershipRepository extends JpaRepository<Membership, UUID> {

    List<Membership> findByUserId(UUID userId);
}
