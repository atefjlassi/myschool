package com.myschool.platform.internal.domain;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface SetupProgressRepository extends JpaRepository<SetupProgressEntry, UUID> {

    List<SetupProgressEntry> findAllByOrderByCompletedAtAsc();
}
