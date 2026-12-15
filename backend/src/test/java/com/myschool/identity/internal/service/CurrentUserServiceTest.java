package com.myschool.identity.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.domain.Grant;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.domain.Role;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationSummary;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class CurrentUserServiceTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final UUID ORG_A = UUID.randomUUID();
    private static final UUID ORG_B = UUID.randomUUID();
    private static final OrganizationSummary A = new OrganizationSummary(ORG_A, "A", null, OrganizationStatus.ACTIVE);
    private static final OrganizationSummary B = new OrganizationSummary(ORG_B, "B", "ب", OrganizationStatus.TRIAL);

    @Mock
    private AppUserRepository appUserRepository;

    @Mock
    private MembershipQueries membershipQueries;

    @Mock
    private OrganizationApi organizationApi;

    @InjectMocks
    private CurrentUserService service;

    // AC-10: active tenant, roles in it and switchable organizations
    @Test
    void currentUser_activeTenant_returnsTenantRolesAndOrganizations() {
        givenUserInOrganizations();
        CurrentUser principal = new CurrentUser(
                USER_ID,
                "sub",
                ORG_B,
                Set.of(new Grant(Role.TEACHER, null), new Grant(Role.TEACHER, UUID.randomUUID())),
                false);

        CurrentUserView view = service.currentUser(principal);

        assertThat(view.activeTenant()).isEqualTo(B);
        assertThat(view.roles()).containsExactly(Role.TEACHER);
        assertThat(view.organizations()).containsExactly(A, B);
        assertThat(view.platformAdmin()).isFalse();
    }

    // AC-10: no active tenant -> null tenant, no roles, organizations still listed
    @Test
    void currentUser_noActiveTenant_returnsNullTenantAndNoRoles() {
        givenUserInOrganizations();
        CurrentUser principal = new CurrentUser(USER_ID, "sub", null, Set.of(), true);

        CurrentUserView view = service.currentUser(principal);

        assertThat(view.activeTenant()).isNull();
        assertThat(view.roles()).isEmpty();
        assertThat(view.organizations()).hasSize(2);
        assertThat(view.platformAdmin()).isTrue();
    }

    private void givenUserInOrganizations() {
        given(appUserRepository.findById(USER_ID))
                .willReturn(Optional.of(AppUser.builder()
                        .id(USER_ID)
                        .displayName("Name")
                        .preferredLocale("fr")
                        .build()));
        given(membershipQueries.activeTenantIds(USER_ID)).willReturn(Set.of(ORG_A, ORG_B));
        given(organizationApi.findSummaries(Set.of(ORG_A, ORG_B))).willReturn(List.of(A, B));
    }
}
