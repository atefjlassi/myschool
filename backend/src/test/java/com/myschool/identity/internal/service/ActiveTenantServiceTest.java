package com.myschool.identity.internal.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.web.ApiProblemException;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
class ActiveTenantServiceTest {

    private static final CurrentUser USER = new CurrentUser(UUID.randomUUID(), "kc-sub", null, Set.of(), false);
    private static final UUID ORGANIZATION = UUID.randomUUID();

    @Mock
    private MembershipQueries membershipQueries;

    @Mock
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @Mock
    private OrganizationApi organizationApi;

    @InjectMocks
    private ActiveTenantService service;

    // AC-11
    @Test
    void setActiveTenant_activeMember_updatesKeycloakAttribute() {
        given(membershipQueries.hasActiveMembership(USER.userId(), ORGANIZATION))
                .willReturn(true);

        service.setActiveTenant(USER, ORGANIZATION);

        verify(keycloakUserAdminClient).setActiveTenant(USER.userId(), "kc-sub", ORGANIZATION);
    }

    // F-004 AC-9: archived organization -> 403 organization.archived, Keycloak not called
    @Test
    void setActiveTenant_archivedOrganization_throwsArchivedWithoutCallingKeycloak() {
        given(membershipQueries.hasActiveMembership(USER.userId(), ORGANIZATION))
                .willReturn(true);
        given(organizationApi.findStatus(ORGANIZATION)).willReturn(Optional.of(OrganizationStatus.ARCHIVED));

        assertThatThrownBy(() -> service.setActiveTenant(USER, ORGANIZATION))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.FORBIDDEN)
                .hasFieldOrPropertyWithValue("code", "organization.archived");
        verifyNoInteractions(keycloakUserAdminClient);
    }

    // AC-11: no membership -> 403 tenant.forbidden, Keycloak not called
    @Test
    void setActiveTenant_notMember_throwsTenantForbiddenWithoutCallingKeycloak() {
        given(membershipQueries.hasActiveMembership(USER.userId(), ORGANIZATION))
                .willReturn(false);

        assertThatThrownBy(() -> service.setActiveTenant(USER, ORGANIZATION))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.FORBIDDEN)
                .hasFieldOrPropertyWithValue("code", "tenant.forbidden");
        verifyNoInteractions(keycloakUserAdminClient);
    }
}
