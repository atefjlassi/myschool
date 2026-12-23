package com.myschool.finance.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface StudentFeeFileRepository extends JpaRepository<StudentFeeFile, UUID> {

    Optional<StudentFeeFile> findByStudentIdAndAcademicYearId(UUID studentId, UUID academicYearId);

    List<StudentFeeFile> findByStudentIdInAndAcademicYearId(Collection<UUID> studentIds, UUID academicYearId);

    List<StudentFeeFile> findByFeePlanId(UUID feePlanId);

    List<StudentFeeFile> findByStudentIdIn(Collection<UUID> studentIds);

    /** Fees still running, in any establishment and year (sibling ranks, AC-25). */
    List<StudentFeeFile> findByStudentIdInAndEndedOnIsNull(Collection<UUID> studentIds);
}
