package com.myschool.finance.internal.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface FeePlanRepository extends JpaRepository<FeePlan, UUID> {

    Optional<FeePlan> findByEstablishmentIdAndAcademicYearId(UUID establishmentId, UUID academicYearId);
}
