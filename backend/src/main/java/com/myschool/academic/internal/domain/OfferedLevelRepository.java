package com.myschool.academic.internal.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface OfferedLevelRepository extends JpaRepository<OfferedLevel, UUID> {

    List<OfferedLevel> findByAcademicYearIdOrderBySortOrderAscIdAsc(UUID academicYearId);

    Optional<OfferedLevel> findByIdAndAcademicYearId(UUID id, UUID academicYearId);

    boolean existsByAcademicYearIdAndActiveTrue(UUID academicYearId);
}
