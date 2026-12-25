package com.myschool.finance.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface CreditUseRepository extends JpaRepository<CreditUse, UUID> {

    Optional<CreditUse> findByIdempotencyKey(UUID idempotencyKey);

    Optional<CreditUse> findByIdAndEstablishmentId(UUID id, UUID establishmentId);

    List<CreditUse> findByIdIn(Collection<UUID> ids);
}
