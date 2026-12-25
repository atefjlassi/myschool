package com.myschool.finance.internal.domain;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface PaymentMeansRepository extends JpaRepository<PaymentMeans, UUID> {

    List<PaymentMeans> findByPaymentIdOrderByLineNoAsc(UUID paymentId);
}
