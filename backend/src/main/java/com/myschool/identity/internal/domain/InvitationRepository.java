package com.myschool.identity.internal.domain;

import com.myschool.shared.security.Role;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-scoped (Hibernate {@code @TenantId} + RLS): only sees the current tenant's invitations. */
public interface InvitationRepository extends JpaRepository<Invitation, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from Invitation i where i.id = :id")
    Optional<Invitation> findByIdForUpdate(@Param("id") UUID id);

    boolean existsByEmailAndRoleAndStatus(String email, Role role, InvitationStatus status);

    @Query("select i from Invitation i order by i.createdAt desc, i.id desc")
    Page<Invitation> findPage(Pageable pageable);
}
