package com.myschool.finance.internal.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface SchoolServiceRepository extends JpaRepository<SchoolService, UUID> {

    List<SchoolService> findByEstablishmentIdOrderBySortOrderAscIdAsc(UUID establishmentId);

    List<SchoolService> findByEstablishmentIdAndActiveTrueOrderBySortOrderAscIdAsc(UUID establishmentId);

    Optional<SchoolService> findByIdAndEstablishmentId(UUID id, UUID establishmentId);

    long countByEstablishmentId(UUID establishmentId);

    @Query("select coalesce(max(s.sortOrder), 0) from SchoolService s where s.establishmentId = :establishmentId")
    int maxSortOrder(@Param("establishmentId") UUID establishmentId);

    @Query("select count(s) > 0 from SchoolService s where s.establishmentId = :establishmentId"
            + " and lower(s.nameFr) = lower(:name) and (:excludedId is null or s.id <> :excludedId)")
    boolean existsNameFr(
            @Param("establishmentId") UUID establishmentId,
            @Param("name") String name,
            @Param("excludedId") UUID excludedId);
}
