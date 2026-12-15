package com.myschool.platform.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Organizations are platform-owned (no tenant restriction, no RLS). */
public interface OrganizationRepository
        extends JpaRepository<Organization, UUID>, JpaSpecificationExecutor<Organization> {

    List<Organization> findByIdInOrderByLegalNameFrAsc(Collection<UUID> ids);

    boolean existsBySlug(String slug);

    /** Slugs equal to {@code base} or starting with {@code base-} (collision suffixes). */
    @Query("select o.slug from Organization o where o.slug = :base or o.slug like concat(:base, '-%')")
    List<String> findSlugFamily(@Param("base") String base);
}
