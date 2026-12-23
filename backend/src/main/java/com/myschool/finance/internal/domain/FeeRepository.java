package com.myschool.finance.internal.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface FeeRepository extends JpaRepository<Fee, UUID> {

    List<Fee> findByFeePlanIdOrderBySortOrderAscIdAsc(UUID feePlanId);

    Optional<Fee> findByIdAndFeePlanId(UUID id, UUID feePlanId);

    /** AC-23: fees of a service that never had a price; their periods go with them (cascade). */
    @Modifying(flushAutomatically = true)
    @Query("delete from Fee f where f.schoolServiceId = :serviceId"
            + " and not exists (select 1 from FeePrice p where p.feeId = f.id)")
    int deleteUnpricedOfService(@Param("serviceId") UUID serviceId);
}
