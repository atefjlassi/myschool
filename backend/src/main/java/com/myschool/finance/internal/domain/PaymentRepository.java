package com.myschool.finance.internal.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface PaymentRepository extends JpaRepository<Payment, UUID> {

    Optional<Payment> findByIdAndEstablishmentId(UUID id, UUID establishmentId);

    Optional<Payment> findByIdempotencyKey(UUID idempotencyKey);
}
