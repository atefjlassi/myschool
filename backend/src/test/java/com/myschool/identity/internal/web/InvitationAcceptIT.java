package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_B;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantProbeController;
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
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * F-004 AC-3, AC-4, AC-5, AC-19: authenticated acceptance creates (or reuses) the OWNER membership in
 * the invitation's tenant and marks the invitation used, in one audited transaction.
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

    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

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

    // AC-4: an existing user of another organization gets the membership, no second app_user
    @Test
    void accept_existingUserOtherOrg_addsMembership_noNewAppUser() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, OWNER_A.email(), "fr");
        long users = countUsers();

        assertThat(accept(invitation.token(), fixture.bearer(OWNER_A, ORG_A))).hasStatus(HttpStatus.OK);

        assertThat(countUsers()).isEqualTo(users);
        assertThat(memberships(OWNER_A.id()))
                .extracting(row -> row.get("tenant_id") + ":" + row.get("role"))
                .containsExactlyInAnyOrder(ORG_A + ":OWNER", ORG_B + ":OWNER");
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
