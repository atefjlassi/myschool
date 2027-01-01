package com.myschool.academic.internal.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface SubjectRepository extends JpaRepository<Subject, UUID> {

    List<Subject> findByEstablishmentId(UUID establishmentId);

    Optional<Subject> findByIdAndEstablishmentId(UUID id, UUID establishmentId);
}
