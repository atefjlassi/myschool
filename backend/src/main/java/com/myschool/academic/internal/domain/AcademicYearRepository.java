package com.myschool.academic.internal.domain;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface AcademicYearRepository extends JpaRepository<AcademicYear, UUID> {

    @EntityGraph(attributePaths = "terms")
    List<AcademicYear> findByEstablishmentIdOrderByStartDateDesc(UUID establishmentId);

    @EntityGraph(attributePaths = "terms")
    Optional<AcademicYear> findByIdAndEstablishmentId(UUID id, UUID establishmentId);

    long countByEstablishmentId(UUID establishmentId);

    @Query("select count(y) > 0 from AcademicYear y where y.establishmentId = :establishmentId"
            + " and y.label = :label and (:excludedId is null or y.id <> :excludedId)")
    boolean existsLabel(
            @Param("establishmentId") UUID establishmentId,
            @Param("label") String label,
            @Param("excludedId") UUID excludedId);

    @Query("select count(y) > 0 from AcademicYear y where y.establishmentId = :establishmentId"
            + " and y.startDate <= :endDate and y.endDate >= :startDate"
            + " and (:excludedId is null or y.id <> :excludedId)")
    boolean existsOverlap(
            @Param("establishmentId") UUID establishmentId,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            @Param("excludedId") UUID excludedId);
}
