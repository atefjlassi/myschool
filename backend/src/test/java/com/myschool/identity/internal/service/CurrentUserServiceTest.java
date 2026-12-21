package com.myschool.identity.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.platform.Cycle;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationPlan;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationSummary;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import java.time.LocalDate;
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

    @Mock
    private EstablishmentApi establishmentApi;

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
                Set.of(new AccessGrant(Role.TEACHER, null), new AccessGrant(Role.TEACHER, UUID.randomUUID())),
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

    // F-004 AC-9: archived organizations are neither offered nor active
    @Test
    void currentUser_archivedActiveTenant_excludedAndNotActive() {
        OrganizationSummary archived = new OrganizationSummary(ORG_B, "B", null, OrganizationStatus.ARCHIVED);
        given(appUserRepository.findById(USER_ID))
                .willReturn(Optional.of(AppUser.builder()
                        .id(USER_ID)
                        .displayName("Name")
                        .preferredLocale("fr")
                        .build()));
        given(membershipQueries.activeTenantIds(USER_ID)).willReturn(Set.of(ORG_A, ORG_B));
        given(organizationApi.findSummaries(Set.of(ORG_A, ORG_B))).willReturn(List.of(A, archived));

        CurrentUserView view = service.currentUser(
                new CurrentUser(USER_ID, "sub", ORG_B, Set.of(new AccessGrant(Role.OWNER, null)), false));

        assertThat(view.organizations()).containsExactly(A);
        assertThat(view.activeTenant()).isNull();
        assertThat(view.activeTenantPlan()).isNull();
    }

    // F-004 AC-11: the owner of the active tenant gets the plan; other roles do not
    @Test
    void currentUser_ownerOfActiveTenant_hasPlan_teacherDoesNot() {
        givenUserInOrganizations();
        OrganizationPlan plan = new OrganizationPlan(300, LocalDate.of(2027, 9, 30));
        given(organizationApi.findPlan(ORG_B)).willReturn(Optional.of(plan));

        CurrentUserView owner = service.currentUser(
                new CurrentUser(USER_ID, "sub", ORG_B, Set.of(new AccessGrant(Role.OWNER, null)), false));
        CurrentUserView teacher = service.currentUser(
                new CurrentUser(USER_ID, "sub", ORG_B, Set.of(new AccessGrant(Role.TEACHER, null)), false));

        assertThat(owner.activeTenantPlan()).isEqualTo(plan);
        assertThat(teacher.activeTenantPlan()).isNull();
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

    // F-102 design 9.2: establishments of a scoped staff grant only; a family role gives none
    @Test
    void currentUser_scopedStaffGrant_listsOnlyItsEstablishments() {
        givenUserInOrganizations();
        EstablishmentSummary e1 = new EstablishmentSummary(UUID.randomUUID(), "E1", null, List.of(Cycle.PRIMARY));
        EstablishmentSummary e2 = new EstablishmentSummary(UUID.randomUUID(), "E2", "ث", List.of(Cycle.PRIMARY));
        given(establishmentApi.findAll()).willReturn(List.of(e1, e2));
        CurrentUser principal = new CurrentUser(
                USER_ID,
                "sub",
                ORG_B,
                Set.of(new AccessGrant(Role.SECRETARY, e2.id()), new AccessGrant(Role.PARENT, null)),
                false);

        assertThat(service.currentUser(principal).establishments())
                .containsExactly(new CurrentUserView.UserEstablishment(e2, List.of(Role.SECRETARY)));
    }

    // F-102 design 9.2: an organization-wide staff grant lists every establishment, oldest first
    @Test
    void currentUser_organizationWideGrant_listsAllEstablishments() {
        givenUserInOrganizations();
        EstablishmentSummary e1 = new EstablishmentSummary(UUID.randomUUID(), "E1", null, List.of(Cycle.PRIMARY));
        EstablishmentSummary e2 = new EstablishmentSummary(UUID.randomUUID(), "E2", null, List.of(Cycle.PRIMARY));
        given(establishmentApi.findAll()).willReturn(List.of(e1, e2));
        CurrentUser principal =
                new CurrentUser(USER_ID, "sub", ORG_B, Set.of(new AccessGrant(Role.DIRECTOR, null)), false);

        assertThat(service.currentUser(principal).establishments())
                .containsExactly(
                        new CurrentUserView.UserEstablishment(e1, List.of(Role.DIRECTOR)),
                        new CurrentUserView.UserEstablishment(e2, List.of(Role.DIRECTOR)));
    }

    // review #6: roles per establishment; organization-wide grants count for every establishment
    @Test
    void currentUser_mixedGrants_rolesPerEstablishment() {
        givenUserInOrganizations();
        EstablishmentSummary e1 = new EstablishmentSummary(UUID.randomUUID(), "E1", null, List.of(Cycle.PRIMARY));
        EstablishmentSummary e2 = new EstablishmentSummary(UUID.randomUUID(), "E2", null, List.of(Cycle.PRIMARY));
        EstablishmentSummary e3 = new EstablishmentSummary(UUID.randomUUID(), "E3", null, List.of(Cycle.PRIMARY));
        given(establishmentApi.findAll()).willReturn(List.of(e1, e2, e3));
        CurrentUser principal = new CurrentUser(
                USER_ID,
                "sub",
                ORG_B,
                Set.of(
                        new AccessGrant(Role.SECRETARY, e2.id()),
                        new AccessGrant(Role.ACCOUNTANT, null),
                        new AccessGrant(Role.TEACHER, e3.id()),
                        new AccessGrant(Role.PARENT, null)),
                false);

        assertThat(service.currentUser(principal).establishments())
                .containsExactly(
                        new CurrentUserView.UserEstablishment(e1, List.of(Role.ACCOUNTANT)),
                        new CurrentUserView.UserEstablishment(e2, List.of(Role.SECRETARY, Role.ACCOUNTANT)),
                        new CurrentUserView.UserEstablishment(e3, List.of(Role.ACCOUNTANT, Role.TEACHER)));
    }

    // F-102 design 9.2: no active tenant, or only family roles -> empty
    @Test
    void currentUser_noTenantOrFamilyOnly_noEstablishments() {
        givenUserInOrganizations();

        assertThat(service.currentUser(new CurrentUser(USER_ID, "sub", null, Set.of(), false))
                        .establishments())
                .isEmpty();
        assertThat(service.currentUser(new CurrentUser(
                                USER_ID, "sub", ORG_B, Set.of(new AccessGrant(Role.PARENT, null)), false))
                        .establishments())
                .isEmpty();
    }
}
