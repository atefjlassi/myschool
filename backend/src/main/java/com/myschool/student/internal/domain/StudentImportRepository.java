package com.myschool.student.internal.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/** Imports of the current tenant (Hibernate tenant filter + RLS), always loaded with their establishment. */
public interface StudentImportRepository extends JpaRepository<StudentImport, UUID> {

    Page<StudentImport> findByEstablishmentIdOrderByCreatedAtDescIdDesc(UUID establishmentId, Pageable page);

    Optional<StudentImport> findByIdAndEstablishmentId(UUID id, UUID establishmentId);
}
