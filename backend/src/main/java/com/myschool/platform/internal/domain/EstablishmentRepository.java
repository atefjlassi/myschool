package com.myschool.platform.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface EstablishmentRepository extends JpaRepository<Establishment, UUID> {

    Page<Establishment> findByIdIn(Collection<UUID> ids, Pageable pageable);

    List<Establishment> findAllByOrderByCreatedAtAscIdAsc();

    @Query("select count(e) > 0 from Establishment e where lower(e.nameFr) = lower(:name)"
            + " and (:excludedId is null or e.id <> :excludedId)")
    boolean existsByNameFr(@Param("name") String name, @Param("excludedId") UUID excludedId);
}
