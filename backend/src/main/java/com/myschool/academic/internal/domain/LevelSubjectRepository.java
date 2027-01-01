package com.myschool.academic.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface LevelSubjectRepository extends JpaRepository<LevelSubject, UUID> {

    List<LevelSubject> findByAcademicYearIdAndActiveTrue(UUID academicYearId);

    List<LevelSubject> findByOfferedLevelIdInAndActiveTrueOrderBySortOrderAscIdAsc(Collection<UUID> offeredLevelIds);

    /** Active and hidden ones, in the order of the report card. */
    List<LevelSubject> findByOfferedLevelIdOrderBySortOrderAscIdAsc(UUID offeredLevelId);
}
