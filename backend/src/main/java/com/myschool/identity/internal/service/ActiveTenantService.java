package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * {@code POST /api/v1/me/active-tenant} (AC-11): records the organization as the user's next active
 * tenant (Keycloak attribute read by the {@code tenant_id} mapper on the next refresh). Requires an
 * active membership; otherwise {@code 403 tenant.forbidden}, and an archived organization gives {@code
 * 403 organization.archived} (F-004 AC-9); Keycloak is then not called. No DB write.
 */
@Service
@RequiredArgsConstructor
public class ActiveTenantService {

    private final MembershipQueries membershipQueries;
    private final KeycloakUserAdminClient keycloakUserAdminClient;
    private final OrganizationApi organizationApi;

    public void setActiveTenant(CurrentUser principal, UUID organizationId) {
        if (!membershipQueries.hasActiveMembership(principal.userId(), organizationId)) {
            throw new ApiProblemException(
                    HttpStatus.FORBIDDEN, ProblemCodes.TENANT_FORBIDDEN, "No active membership in the organization");
        }
        if (organizationApi.findStatus(organizationId).orElse(null) == OrganizationStatus.ARCHIVED) {
            throw new ApiProblemException(
                    HttpStatus.FORBIDDEN, ProblemCodes.ORGANIZATION_ARCHIVED, "Archived organization");
        }
        keycloakUserAdminClient.setActiveTenant(principal.userId(), principal.subject(), organizationId);
    }
}
