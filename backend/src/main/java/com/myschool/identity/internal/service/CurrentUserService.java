package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationPlan;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationSummary;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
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
    private final EstablishmentApi establishmentApi;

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
        List<CurrentUserView.UserEstablishment> establishments =
                activeTenant == null ? List.of() : staffEstablishments(principal.grants());
        return new CurrentUserView(
                user,
                activeTenant,
                roles,
                organizations,
                principal.platformAdmin(),
                plan,
                establishments,
                // F-107 AC-23: every access was stopped (nothing to say to an account that never had one)
                tenantIds.isEmpty() && membershipQueries.hasAnyMembership(principal.userId()));
    }

    /**
     * F-102 design 9.2 (+ review #6): establishments covered by the staff grants in the active tenant (all for
     * an organization-wide grant), oldest first, each with the user's staff roles there (establishment grants
     * for it plus organization-wide grants), in {@link Role} order. The tenant is bound by the resolution
     * filter.
     */
    private List<CurrentUserView.UserEstablishment> staffEstablishments(Set<AccessGrant> grants) {
        List<AccessGrant> staff =
                grants.stream().filter(grant -> grant.role().isStaff()).toList();
        if (staff.isEmpty()) {
            return List.of();
        }
        return establishmentApi.findAll().stream()
                .map(establishment -> new CurrentUserView.UserEstablishment(
                        establishment,
                        staff.stream()
                                .filter(grant -> grant.covers(establishment.id()))
                                .map(AccessGrant::role)
                                .distinct()
                                .sorted()
                                .toList()))
                .filter(item -> !item.roles().isEmpty())
                .toList();
    }
}
