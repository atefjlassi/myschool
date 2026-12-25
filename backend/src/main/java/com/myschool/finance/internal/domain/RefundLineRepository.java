package com.myschool.finance.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface RefundLineRepository extends JpaRepository<RefundLine, UUID> {

    List<RefundLine> findByRefundId(UUID refundId);

    List<RefundLine> findByPaymentMeansIdIn(Collection<UUID> paymentMeansIds);
}
