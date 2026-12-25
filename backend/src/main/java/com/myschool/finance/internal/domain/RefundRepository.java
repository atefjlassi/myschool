package com.myschool.finance.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface RefundRepository extends JpaRepository<Refund, UUID> {

    Optional<Refund> findByIdAndEstablishmentId(UUID id, UUID establishmentId);

    Optional<Refund> findByIdempotencyKey(UUID idempotencyKey);

    List<Refund> findByIdInOrderByRecordedAtDescIdDesc(Collection<UUID> ids);
}
