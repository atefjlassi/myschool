package com.myschool.finance.internal.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface PaymentRepository extends JpaRepository<Payment, UUID> {

    /** A payment received in MySchool: money paid before it cannot be opened, cancelled or printed (F-110). */
    default Optional<Payment> findReceived(UUID id, UUID establishmentId) {
        return findByIdAndEstablishmentIdAndOrigin(id, establishmentId, Payment.Origin.RECEIVED);
    }

    Optional<Payment> findByIdAndEstablishmentIdAndOrigin(UUID id, UUID establishmentId, Payment.Origin origin);

    Optional<Payment> findByIdempotencyKey(UUID idempotencyKey);
}
