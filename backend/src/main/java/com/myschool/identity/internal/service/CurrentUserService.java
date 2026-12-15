package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.domain.Role;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationPlan;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationSummary;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** {@code GET /api/v1/me} (F-002 AC-10; F-004 AC-9 archived excluded, AC-11 owner plan). */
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
        // F-004 AC-9: an archived organization is never offered nor active
        List<OrganizationSummary> organizations = organizationApi.findSummaries(tenantIds).stream()
                .filter(organization -> organization.status() != OrganizationStatus.ARCHIVED)
                .toList();
        OrganizationSummary activeTenant = principal.tenantId() == null
                ? null
                : organizations.stream()
                        .filter(organization -> Objects.equals(organization.id(), principal.tenantId()))
                        .findFirst()
                        .orElse(null);
        List<Role> roles = activeTenant == null ? List.of() : principal.roles();
        // F-004 AC-11: commercial data only for the owner of the active organization
        OrganizationPlan plan = activeTenant != null && roles.contains(Role.OWNER)
                ? organizationApi.findPlan(activeTenant.id()).orElse(null)
                : null;
        return new CurrentUserView(user, activeTenant, roles, organizations, principal.platformAdmin(), plan);
    }
}
