package com.myschool.platform.internal.service;

import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationSummary;
import com.myschool.platform.internal.domain.Organization;
import com.myschool.platform.internal.domain.OrganizationRepository;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class OrganizationQueryService implements OrganizationApi {

    private final OrganizationRepository organizationRepository;

    @Override
    public List<OrganizationSummary> findSummaries(Collection<UUID> organizationIds) {
        if (organizationIds.isEmpty()) {
            return List.of();
        }
        return organizationRepository.findByIdInOrderByLegalNameFrAsc(organizationIds).stream()
                .map(OrganizationQueryService::toSummary)
                .toList();
    }

    private static OrganizationSummary toSummary(Organization organization) {
        return new OrganizationSummary(
                organization.getId(),
                organization.getLegalNameFr(),
                organization.getLegalNameAr(),
                organization.getStatus());
    }
}
