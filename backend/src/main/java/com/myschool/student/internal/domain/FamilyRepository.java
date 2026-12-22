package com.myschool.student.internal.domain;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Families of the current tenant (Hibernate tenant filter + RLS). Endpoints load them only through {@code
 * student.internal.service.StudentAccess} (derived family scope, ADR-0014 §1b).
 */
public interface FamilyRepository extends JpaRepository<Family, UUID> {

    /** Those of {@code ids} (non-empty) that exist in the tenant. */
    @Query("select f.id from Family f where f.id in :ids")
    Set<UUID> findIdsIn(@Param("ids") Collection<UUID> ids);

    /** Families created by an import, locked for its undo (F-109). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select f from Family f where f.importId = :importId order by f.id")
    List<Family> lockByImportId(@Param("importId") UUID importId);

    /** Existence in the tenant only (organization-wide scope, or the sibling-add exception). */
    @Query("select f from Family f where f.id = :id")
    Optional<Family> findInTenant(@Param("id") UUID id);

    /** The family when at least one of its students (archived included) is in {@code scope} (non-empty). */
    @Query("select f from Family f where f.id = :id and exists"
            + " (select 1 from Student s where s.familyId = f.id and s.establishmentId in :scope)")
    Optional<Family> findVisible(@Param("id") UUID id, @Param("scope") Collection<UUID> scope);
}
