package com.myschool.academic.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface SchoolClassRepository extends JpaRepository<SchoolClass, UUID> {

    List<SchoolClass> findByAcademicYearId(UUID academicYearId);

    List<SchoolClass> findByOfferedLevelId(UUID offeredLevelId);

    Optional<SchoolClass> findByIdAndAcademicYearId(UUID id, UUID academicYearId);

    long countByAcademicYearId(UUID academicYearId);

    long countByAcademicYearIdInAndActiveTrue(Collection<UUID> academicYearIds);

    boolean existsByAcademicYearIdAndActiveTrue(UUID academicYearId);

    @Query("select distinct c.offeredLevelId from SchoolClass c where c.offeredLevelId in :ids")
    List<UUID> offeredLevelsWithClasses(@Param("ids") Collection<UUID> offeredLevelIds);
}
