package com.myschool.student.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Enrollments of the current tenant (Hibernate tenant filter + RLS), always loaded with their student. */
public interface EnrollmentRepository extends JpaRepository<Enrollment, UUID> {

    List<Enrollment> findByStudentId(UUID studentId);

    List<Enrollment> findByStudentIdIn(Collection<UUID> studentIds);

    Optional<Enrollment> findByIdAndStudentId(UUID id, UUID studentId);

    Optional<Enrollment> findByStudentIdAndAcademicYearId(UUID studentId, UUID academicYearId);

    List<Enrollment> findByStudentIdInAndAcademicYearId(Collection<UUID> studentIds, UUID academicYearId);
}
