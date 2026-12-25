package com.myschool.finance.internal.domain;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface ReceiptRepository extends JpaRepository<Receipt, UUID> {

    Optional<Receipt> findByPaymentId(UUID paymentId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Receipt r where r.paymentId = :paymentId")
    Optional<Receipt> lockByPaymentId(@Param("paymentId") UUID paymentId);

    /** 1 = this one is the original (F-105 AC-49), 0 = it was opened before. */
    @Modifying(flushAutomatically = true)
    @Query("update Receipt r set r.firstOpenedAt = :at, r.firstOpenedBy = :by, r.updatedAt = :at, r.updatedBy = :by,"
            + " r.version = r.version + 1 where r.id = :id and r.firstOpenedAt is null")
    int open(@Param("id") UUID id, @Param("at") Instant at, @Param("by") UUID by);

    List<Receipt> findByPaymentIdIn(Collection<UUID> paymentIds);
}
