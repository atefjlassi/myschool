package com.myschool.platform;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Public API of the platform module for organizations (tenants). */
public interface OrganizationApi {

    /**
     * Summaries of the given organizations, sorted by {@code legalNameFr}. Unknown ids are ignored.
     * Callers must only pass ids the current user is allowed to see (e.g. from their memberships).
     */
    List<OrganizationSummary> findSummaries(Collection<UUID> organizationIds);

    /** Summary of one organization, read from the database (not cached). */
    Optional<OrganizationSummary> findSummary(UUID organizationId);

    /**
     * Status of an organization, cached 30 s (evicted locally on {@link OrganizationStatusChanged};
     * other instances converge within 30 s). Empty for an unknown id.
     */
    Optional<OrganizationStatus> findStatus(UUID organizationId);

    /** Plan of an organization (not cached). */
    Optional<OrganizationPlan> findPlan(UUID organizationId);
}
