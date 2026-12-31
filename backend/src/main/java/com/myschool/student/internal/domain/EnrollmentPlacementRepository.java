package com.myschool.student.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Placements of the current tenant (Hibernate tenant filter + RLS). */
public interface EnrollmentPlacementRepository extends JpaRepository<EnrollmentPlacement, UUID> {

    /** Most recent first. */
    List<EnrollmentPlacement> findByEnrollmentIdOrderByFromDateDesc(UUID enrollmentId);

    List<EnrollmentPlacement> findByEnrollmentIdIn(Collection<UUID> enrollmentIds);

    /** AC-7: active students now in the class. */
    @Query("select count(p) from EnrollmentPlacement p, Enrollment e, Student s where p.schoolClassId = :classId"
            + " and p.toDate is null and e.id = p.enrollmentId and e.endedOn is null and s.id = e.studentId"
            + " and s.status = com.myschool.student.StudentStatus.ACTIVE")
    long countActiveInClass(@Param("classId") UUID classId);

    /** AC-7, F-111: the same students. */
    @Query("select s from EnrollmentPlacement p, Enrollment e, Student s where p.schoolClassId = :classId"
            + " and p.toDate is null and e.id = p.enrollmentId and e.endedOn is null and s.id = e.studentId"
            + " and s.status = com.myschool.student.StudentStatus.ACTIVE")
    List<Student> findActiveInClass(@Param("classId") UUID classId);

    /** AC-7, F-111: class and number of the same students. */
    @Query("select p.schoolClassId, count(p) from EnrollmentPlacement p, Enrollment e, Student s"
            + " where p.schoolClassId in :classIds"
            + " and p.toDate is null and e.id = p.enrollmentId and e.endedOn is null and s.id = e.studentId"
            + " and s.status = com.myschool.student.StudentStatus.ACTIVE group by p.schoolClassId")
    List<Object[]> countActiveInClasses(@Param("classIds") Collection<UUID> classIds);

    /** AC-17: active students now at the level, with or without a class. */
    @Query("select count(p) from EnrollmentPlacement p, Enrollment e, Student s where p.offeredLevelId = :levelId"
            + " and p.toDate is null and e.id = p.enrollmentId and e.endedOn is null and s.id = e.studentId"
            + " and s.status = com.myschool.student.StudentStatus.ACTIVE")
    long countActiveAtLevel(@Param("levelId") UUID levelId);
}
