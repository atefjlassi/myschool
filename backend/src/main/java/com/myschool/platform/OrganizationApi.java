package com.myschool.platform;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

/** Public API of the platform module for organizations (tenants). */
public interface OrganizationApi {

    /**
     * Summaries of the given organizations, sorted by {@code legalNameFr}. Unknown ids are ignored.
     * Callers must only pass ids the current user is allowed to see (e.g. from their memberships).
     */
    List<OrganizationSummary> findSummaries(Collection<UUID> organizationIds);
}
