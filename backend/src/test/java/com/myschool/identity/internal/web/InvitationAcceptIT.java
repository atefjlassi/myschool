package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_A;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_B;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.willReturn;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.domain.AccountBindings;
import com.myschool.identity.internal.domain.Role;
import com.myschool.identity.internal.invitation.PublicInvitationService;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.shared.tenant.TenantScope;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantProbeController;
import com.myschool.testsupport.TenantTestSupport;
import com.myschool.testsupport.TestJwtIssuer;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * F-004 AC-3, AC-4, AC-5, AC-19: authenticated acceptance creates (or reuses) the OWNER membership in
 * the invitation's tenant and marks the invitation used, in one audited transaction. F-006 AC-6 (ADR-0013):
 * an account bound to another organization is refused with {@code 409 invitation.accountInOtherOrganization}.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class InvitationAcceptIT {

    /** A person invited to organization C, not yet a user of ours (JIT-provisioned on first call). */
    private static final TestUser INVITEE = new TestUser(
            UUID.fromString("00000000-0000-7000-8000-000000000299"),
            "kc-invitee",
            "invitee@test.local",
            "Invitee",
            false);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final TestJwtIssuer jwtIssuer;
    private final PublicInvitationService invitationService;

    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

    /** Real behaviour unless a test stubs it (F-006 race net). */
    @MockitoSpyBean
    private AccountBindings accountBindings;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-3 + AC-19: membership + invitation ACCEPTED + audit, all committed together; authorities evicted
    @Test
    void accept_matchingVerifiedEmail_createsOwnerMembership_marksAccepted_auditInSameTx() {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, INVITEE.email(), "fr");
        // fills the authorities cache with "no membership in C"
        assertProblem(probe(INVITEE, ORG_WITHOUT_MEMBERS), HttpStatus.FORBIDDEN, "tenant.forbidden");

        MvcTestResult result = accept(invitation.token(), fixture.bearer(INVITEE, null));

        assertThat(result).hasStatus(HttpStatus.OK);
        assertThat(Json.body(result).get("organizationId").asString()).isEqualTo(ORG_WITHOUT_MEMBERS.toString());
        assertThat(Json.body(result).get("role").asString()).isEqualTo("OWNER");
        UUID inviteeId = appUserId(INVITEE.sub());
        assertThat(memberships(inviteeId))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("tenant_id", ORG_WITHOUT_MEMBERS)
                        .containsEntry("role", "OWNER")
                        .containsEntry("status", "ACTIVE")
                        .containsEntry("establishment_id", null)
                        .containsEntry("created_by", inviteeId));
        assertThat(InvitationFixture.row(fixture, invitation.id()))
                .containsEntry("status", "ACCEPTED")
                .containsEntry("accepted_by", inviteeId);
        assertThat(fixture.auditRows("invitation.accepted"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "ok")
                        .containsEntry("actor_user_id", inviteeId)
                        .containsEntry("platform_scope", false)
                        .containsEntry("tenant_id", ORG_WITHOUT_MEMBERS)
                        .containsEntry("target_id", invitation.id()));
        // MembershipChanged evicted the cached empty grants: the new owner can work in C right away
        assertThat(probe(INVITEE, ORG_WITHOUT_MEMBERS)).hasStatus(HttpStatus.OK);
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(invitation.token(), "invitee"));
    }

    // AC-4 (amended by F-006): an existing user whose memberships elsewhere are all revoked gets the
    // membership, no second app_user (a removed membership frees the account, ADR-0013)
    @Test
    void accept_existingUserOtherOrgRevoked_addsMembership_noNewAppUser() {
        fixture.revokeMembership(MEMBERSHIP_OWNER_A);
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, OWNER_A.email(), "fr");
        long users = countUsers();

        assertThat(accept(invitation.token(), fixture.bearer(OWNER_A, null))).hasStatus(HttpStatus.OK);

        assertThat(countUsers()).isEqualTo(users);
        assertThat(memberships(OWNER_A.id()))
                .extracting(row -> row.get("tenant_id") + ":" + row.get("role") + ":" + row.get("status"))
                .containsExactlyInAnyOrder(ORG_A + ":OWNER:REVOKED", ORG_B + ":OWNER:ACTIVE");
    }

    // F-006 AC-6 (AC-1): staff of A accepting an OWNER invitation of B -> 409, nothing written, invitation
    // still PENDING, no active-tenant switch, denied audit without email
    @Test
    void accept_staffAccountOfOtherOrganization_409NothingWrittenDeniedAudit() throws Exception {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, OWNER_A.email(), "fr");

        MvcTestResult result = accept(invitation.token(), fixture.bearer(OWNER_A, ORG_A));

        assertProblem(result, HttpStatus.CONFLICT, "invitation.accountInOtherOrganization");
        assertThat(result.getResponse().getContentAsString()).doesNotContain(OWNER_A.email());
        assertThat(memberships(OWNER_A.id()))
                .extracting(row -> row.get("tenant_id"))
                .containsExactly(ORG_A);
        assertThat(InvitationFixture.row(fixture, invitation.id()))
                .containsEntry("status", "PENDING")
                .containsEntry("accepted_by", null);
        verifyNoInteractions(keycloakUserAdminClient);
        assertThat(fixture.auditRows("invitation.accepted"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "denied")
                        .containsEntry("error_code", "invitation.accountInOtherOrganization")
                        .containsEntry("actor_user_id", OWNER_A.id())
                        .containsEntry("tenant_id", ORG_B)
                        .containsEntry("target_id", invitation.id()));
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(invitation.token(), "owner.a"));
    }

    // F-006 AC-6 (AC-2): a family-only account of A and B cannot accept a staff invitation of C
    @Test
    void accept_familyAccountStaffInvitationElsewhere_409() {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, PARENT_AB.email(), "fr");

        assertProblem(
                accept(invitation.token(), fixture.bearer(PARENT_AB, ORG_A)),
                HttpStatus.CONFLICT,
                "invitation.accountInOtherOrganization");
        assertThat(InvitationFixture.row(fixture, invitation.id())).containsEntry("status", "PENDING");
    }

    // F-006 AC-3: a family-only account of A and B accepts a family invitation of C. Service level: the
    // contract's InvitationRole is OWNER-only until tenant invitations (F-107), so the HTTP response cannot
    // carry PARENT yet; the database side of AC-3 is AccountBindingGuardIT.
    @Test
    void accept_familyAccountFamilyInvitationElsewhere_accepted() {
        InvitationFixture.Created invitation =
                InvitationFixture.pendingWithRole(fixture, ORG_WITHOUT_MEMBERS, PARENT_AB.email(), "PARENT");

        assertThat(acceptAsService(invitation.token(), PARENT_AB).organizationId())
                .isEqualTo(ORG_WITHOUT_MEMBERS);

        assertThat(memberships(PARENT_AB.id()))
                .extracting(row -> row.get("tenant_id"))
                .containsExactlyInAnyOrder(ORG_A, ORG_B, ORG_WITHOUT_MEMBERS);
    }

    // F-006 AC-4: a teacher of A also becomes a parent at A (service level, see above)
    @Test
    void accept_teacherOfAFamilyInvitationInA_accepted() {
        InvitationFixture.Created invitation =
                InvitationFixture.pendingWithRole(fixture, ORG_A, TEACHER_A.email(), "PARENT");

        assertThat(acceptAsService(invitation.token(), TEACHER_A).role()).isEqualTo(Role.PARENT);

        assertThat(memberships(TEACHER_A.id()))
                .extracting(row -> row.get("role"))
                .containsExactlyInAnyOrder("TEACHER", "PARENT");
    }

    // F-006 AC-6 / design 4 race net: the pre-check passed (stubbed) but the database guard refuses at
    // flush -> still 409, nothing written, invitation PENDING
    @Test
    void accept_preCheckPassesButDatabaseGuardRefuses_409() {
        willReturn(true).given(spyTarget()).allows(any(), any(), any());
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, OWNER_A.email(), "fr");

        assertProblem(
                accept(invitation.token(), fixture.bearer(OWNER_A, ORG_A)),
                HttpStatus.CONFLICT,
                "invitation.accountInOtherOrganization");

        assertThat(memberships(OWNER_A.id())).hasSize(1);
        assertThat(InvitationFixture.row(fixture, invitation.id())).containsEntry("status", "PENDING");
        assertThat(fixture.auditRows("invitation.accepted"))
                .singleElement()
                .satisfies(audit -> assertThat(audit).containsEntry("outcome", "denied"));
    }

    // F-006 race net, reactivation path: a revoked OWNER membership in B is reactivated while A is active
    @Test
    void accept_reactivationRefusedByDatabaseGuard_409() {
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO membership (tenant_id, user_id, role, status) VALUES (?, ?, 'OWNER', 'REVOKED')")
                .params(ORG_B, OWNER_A.id())
                .update());
        willReturn(true).given(spyTarget()).allows(any(), any(), any());
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, OWNER_A.email(), "fr");

        assertProblem(
                accept(invitation.token(), fixture.bearer(OWNER_A, ORG_A)),
                HttpStatus.CONFLICT,
                "invitation.accountInOtherOrganization");
        assertThat(memberships(OWNER_A.id()))
                .extracting(row -> row.get("tenant_id") + ":" + row.get("status"))
                .containsExactlyInAnyOrder(ORG_A + ":ACTIVE", ORG_B + ":REVOKED");
    }

    // AC-4: already an active OWNER -> kept, never duplicated
    @Test
    void accept_alreadyActiveMembership_noDuplicate() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, OWNER_A.email(), "fr");

        assertThat(accept(invitation.token(), fixture.bearer(OWNER_A, ORG_A))).hasStatus(HttpStatus.OK);

        assertThat(memberships(OWNER_A.id())).hasSize(1);
        assertThat(InvitationFixture.row(fixture, invitation.id())).containsEntry("status", "ACCEPTED");
    }

    // AC-4: a revoked OWNER membership is reactivated (same row)
    @Test
    void accept_revokedMembership_reactivated() {
        fixture.revokeMembership(MEMBERSHIP_OWNER_B);
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, OWNER_B.email(), "fr");

        assertThat(accept(invitation.token(), fixture.bearer(OWNER_B, null))).hasStatus(HttpStatus.OK);

        assertThat(memberships(OWNER_B.id()))
                .singleElement()
                .satisfies(row ->
                        assertThat(row).containsEntry("id", MEMBERSHIP_OWNER_B).containsEntry("status", "ACTIVE"));
    }

    // design 6.5: double-click safe
    @Test
    void accept_twiceBySameUser_200Idempotent() {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, INVITEE.email(), "fr");
        accept(invitation.token(), fixture.bearer(INVITEE, null));

        assertThat(accept(invitation.token(), fixture.bearer(INVITEE, null))).hasStatus(HttpStatus.OK);

        assertThat(memberships(appUserId(INVITEE.sub()))).hasSize(1);
        assertThat(fixture.auditRows("invitation.accepted")).hasSize(1);
    }

    // AC-5: single use
    @Test
    void accept_usedByAnotherUser_410AlreadyUsed() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, OWNER_B.email(), "fr");
        InvitationFixture.markAccepted(fixture, invitation.id(), OWNER_A.id());

        assertProblem(
                accept(invitation.token(), fixture.bearer(OWNER_B, ORG_B)), HttpStatus.GONE, "invitation.alreadyUsed");
    }

    // AC-5 + AC-19: expired -> 410, nothing created, error audit survives the rollback
    @Test
    void accept_expired_410NoMembershipErrorAudit() {
        InvitationFixture.Created invitation = InvitationFixture.insert(
                fixture,
                ORG_WITHOUT_MEMBERS,
                INVITEE.email(),
                "fr",
                Instant.now().minusSeconds(1));

        assertProblem(accept(invitation.token(), fixture.bearer(INVITEE, null)), HttpStatus.GONE, "invitation.expired");

        assertThat(memberships(appUserId(INVITEE.sub()))).isEmpty();
        assertThat(fixture.auditRows("invitation.accepted"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "error")
                        .containsEntry("error_code", "invitation.expired"));
    }

    // AC-5 / AC-6: revoked
    @Test
    void accept_revoked_410() {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, INVITEE.email(), "fr");
        InvitationFixture.revoke(fixture, invitation.id());

        assertProblem(accept(invitation.token(), fixture.bearer(INVITEE, null)), HttpStatus.GONE, "invitation.revoked");
    }

    // design 6.5: suspended organization
    @Test
    void accept_suspendedOrganization_409() {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, INVITEE.email(), "fr");
        fixture.setOrganizationStatus(ORG_WITHOUT_MEMBERS, "SUSPENDED");

        assertProblem(
                accept(invitation.token(), fixture.bearer(INVITEE, null)),
                HttpStatus.CONFLICT,
                "invitation.organizationUnavailable");
    }

    // AC-3 + AC-19: another person's account -> 403 denied (audited), nothing created
    @Test
    void accept_otherEmail_403EmailMismatchDeniedAudit() throws Exception {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, INVITEE.email(), "fr");

        MvcTestResult result = accept(invitation.token(), fixture.bearer(OWNER_A, ORG_A));

        assertProblem(result, HttpStatus.FORBIDDEN, "invitation.emailMismatch");
        assertThat(result.getResponse().getContentAsString()).doesNotContain(INVITEE.email());
        assertThat(memberships(OWNER_A.id())).hasSize(1);
        assertThat(InvitationFixture.row(fixture, invitation.id())).containsEntry("status", "PENDING");
        assertThat(fixture.auditRows("invitation.accepted"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "denied")
                        .containsEntry("error_code", "invitation.emailMismatch"));
    }

    // AC-3: the right email but not verified -> 403
    @Test
    void accept_unverifiedEmail_403() {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, INVITEE.email(), "fr");
        String token = jwtIssuer.token(claims -> claims.subject(INVITEE.sub())
                .claim("email", INVITEE.email())
                .claim("email_verified", false)
                .claim("name", INVITEE.displayName()));

        assertProblem(accept(invitation.token(), "Bearer " + token), HttpStatus.FORBIDDEN, "invitation.emailMismatch");
    }

    @Test
    void accept_noToken_401() {
        InvitationFixture.Created invitation =
                InvitationFixture.pending(fixture, ORG_WITHOUT_MEMBERS, INVITEE.email(), "fr");

        assertProblem(accept(invitation.token(), null), HttpStatus.UNAUTHORIZED, "auth.unauthenticated");
    }

    @Test
    void accept_unknownToken_404() {
        assertProblem(
                accept(InvitationFixture.newToken(), fixture.bearer(INVITEE, null)),
                HttpStatus.NOT_FOUND,
                "invitation.notFound");
    }

    /** The Mockito spy behind the transactional proxy (stubbing through the proxy needs a transaction). */
    private AccountBindings spyTarget() {
        return AopTestUtils.getUltimateTargetObject(accountBindings);
    }

    /** {@code PublicInvitationService.accept} as the controller calls it, with the user's scope bound. */
    private PublicInvitationService.Acceptance acceptAsService(String token, TestUser user) {
        TenantTestSupport.bind(TenantScope.user(user.id()));
        try {
            return invitationService.accept(
                    token, new PublicInvitationService.AcceptingUser(user.id(), user.email(), true));
        } finally {
            TenantTestSupport.clear();
        }
    }

    private MvcTestResult accept(String token, String bearer) {
        var request = mvc.post().uri("/api/v1/invitations/{token}/accept", token);
        if (bearer != null) {
            request = request.header(HttpHeaders.AUTHORIZATION, bearer);
        }
        return request.exchange();
    }

    private MvcTestResult probe(TestUser user, UUID tenant) {
        return mvc.get()
                .uri(TenantProbeController.PATH)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant))
                .exchange();
    }

    private UUID appUserId(String sub) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id FROM app_user WHERE keycloak_sub = ?")
                .param(sub)
                .query(UUID.class)
                .optional()
                .orElse(null));
    }

    private List<Map<String, Object>> memberships(UUID userId) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT * FROM membership WHERE user_id = ?")
                .param(userId)
                .query()
                .listOfRows());
    }

    private long countUsers() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT count(*) FROM app_user")
                .query(Long.class)
                .single());
    }
}
