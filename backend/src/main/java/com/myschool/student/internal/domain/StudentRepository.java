package com.myschool.student.internal.domain;

import com.myschool.student.StudentStatus;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Students of the current tenant (Hibernate tenant filter + RLS). No establishment scope here: services load
 * records through the scoped loader of checkpoint B (ADR-0014 §1b), never by bare id.
 */
public interface StudentRepository extends JpaRepository<Student, UUID> {

    List<Student> findByFamilyIdOrderByCreatedAtAscIdAsc(UUID familyId);

    long countByFamilyId(UUID familyId);

    long countByStatus(StudentStatus status);
}
