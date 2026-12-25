package com.myschool.student.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Enrollments of the current tenant (Hibernate tenant filter + RLS), always loaded with their student. */
public interface EnrollmentRepository extends JpaRepository<Enrollment, UUID> {

    List<Enrollment> findByStudentId(UUID studentId);

    /** Enrollment, last placement, student. {@code studentId} null = everyone in the year (F-104). */
    @Query("select e, p, s from Enrollment e, EnrollmentPlacement p, Student s where e.academicYearId = :yearId"
            + " and s.id = e.studentId and p.enrollmentId = e.id and (:studentId is null or e.studentId = :studentId)"
            + " and p.fromDate = (select max(q.fromDate) from EnrollmentPlacement q where q.enrollmentId = e.id)")
    List<Object[]> findWithLastPlacement(@Param("yearId") UUID yearId, @Param("studentId") @Nullable UUID studentId);

    /** The same for these students (F-105). */
    @Query("select e, p, s from Enrollment e, EnrollmentPlacement p, Student s where e.academicYearId = :yearId"
            + " and s.id = e.studentId and p.enrollmentId = e.id and e.studentId in :studentIds"
            + " and p.fromDate = (select max(q.fromDate) from EnrollmentPlacement q where q.enrollmentId = e.id)")
    List<Object[]> findWithLastPlacementOf(
            @Param("yearId") UUID yearId, @Param("studentIds") Collection<UUID> studentIds);

    List<Enrollment> findByStudentIdIn(Collection<UUID> studentIds);

    Optional<Enrollment> findByIdAndStudentId(UUID id, UUID studentId);

    Optional<Enrollment> findByStudentIdAndAcademicYearId(UUID studentId, UUID academicYearId);

    List<Enrollment> findByStudentIdInAndAcademicYearId(Collection<UUID> studentIds, UUID academicYearId);
}
