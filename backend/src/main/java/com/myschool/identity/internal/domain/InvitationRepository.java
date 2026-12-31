package com.myschool.identity.internal.domain;

import com.myschool.shared.security.Role;
import jakarta.persistence.LockModeType;
import java.util.List;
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

    /** Platform console: owner invitations only (F-107, ADR-0028 §7). */
    @Query("select i from Invitation i where i.role = com.myschool.shared.security.Role.OWNER"
            + " order by i.createdAt desc, i.id desc")
    Page<Invitation> findOwnerPage(Pageable pageable);

    /** Pending and expired invitations, last sent first. */
    @Query("select i from Invitation i where i.status = com.myschool.identity.internal.domain.InvitationStatus.PENDING"
            + " order by i.lastSentAt desc, i.id desc")
    List<Invitation> findAllPending();

    /** Locked: an acceptance at the same moment is waited for, then no longer pending. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from Invitation i where i.sentBy = :sender"
            + " and i.status = com.myschool.identity.internal.domain.InvitationStatus.PENDING order by i.id")
    List<Invitation> findPendingBySenderForUpdate(@Param("sender") UUID sender);
}
