package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationSummary;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** {@code GET /api/v1/me} (AC-10). */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CurrentUserService {

    private final AppUserRepository appUserRepository;
    private final MembershipQueries membershipQueries;
    private final OrganizationApi organizationApi;

    public CurrentUserView currentUser(CurrentUser principal) {
        AppUser user = appUserRepository
                .findById(principal.userId())
                .orElseThrow(() -> new IllegalStateException("Provisioned user not found"));
        Set<UUID> tenantIds = membershipQueries.activeTenantIds(principal.userId());
        List<OrganizationSummary> organizations = organizationApi.findSummaries(tenantIds);
        OrganizationSummary activeTenant = principal.tenantId() == null
                ? null
                : organizations.stream()
                        .filter(organization -> Objects.equals(organization.id(), principal.tenantId()))
                        .findFirst()
                        .orElse(null);
        return new CurrentUserView(
                user,
                activeTenant,
                activeTenant == null ? List.of() : principal.roles(),
                organizations,
                principal.platformAdmin());
    }
}
