package com.myschool.platform.internal.domain;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface EstablishmentRepository extends JpaRepository<Establishment, UUID> {

    /** Row lock (PESSIMISTIC_WRITE) for the current transaction. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select e from Establishment e where e.id = :id")
    Optional<Establishment> findForUpdateById(@Param("id") UUID id);

    Page<Establishment> findByIdIn(Collection<UUID> ids, Pageable pageable);

    List<Establishment> findAllByOrderByCreatedAtAscIdAsc();

    @Query("select count(e) > 0 from Establishment e where lower(e.nameFr) = lower(:name)"
            + " and (:excludedId is null or e.id <> :excludedId)")
    boolean existsByNameFr(@Param("name") String name, @Param("excludedId") UUID excludedId);
}
