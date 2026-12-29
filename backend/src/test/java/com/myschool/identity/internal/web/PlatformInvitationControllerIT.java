package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_A;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.shared.mail.EmailMessage;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-004 AC-2, AC-6, AC-13, AC-19: invitations from the platform console. F-006 AC-8 / AC-9: an email whose
 * Keycloak account is bound to another organization is refused (Keycloak mocked).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class PlatformInvitationControllerIT {

    private static final String INVITEE = "new.owner@example.tn";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-2 + AC-13: 201, link shown once, only the SHA-256 stored, email in the chosen language, audited
    @Test
    void create_201_hashStoredOnly_emailSentInLanguage() {
        MvcTestResult result = create(ORG_A, "New.Owner@Example.TN", "ar");

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        String url = body.get("invitationUrl").asString();
        assertThat(url).matches("^http://localhost:3000/ar/invitations/[A-Za-z0-9_-]{43}$");
        String token = url.substring(url.lastIndexOf('/') + 1);
        assertThat(body.get("emailDelivery").asString()).isEqualTo("SENT");
        JsonNode invitation = body.get("invitation");
        UUID id = UUID.fromString(invitation.get("id").asString());
        assertThat(invitation.get("email").asString()).isEqualTo(INVITEE);
        assertThat(invitation.get("status").asString()).isEqualTo("PENDING");
        assertThat(invitation.get("role").asString()).isEqualTo("OWNER");
        assertThat(invitation.get("language").asString()).isEqualTo("ar");
        assertThat(invitation.get("sentCount").asInt()).isEqualTo(1);
        assertThat(invitation.get("organizationId").asString()).isEqualTo(ORG_A.toString());

        Map<String, Object> row = InvitationFixture.row(fixture, id);
        assertThat(row.get("token_hash")).isEqualTo(InvitationFixture.hash(token));
        assertThat(row.values().toString()).doesNotContain(token);
        assertThat(row.get("tenant_id")).isEqualTo(ORG_A);

        EmailMessage email = fixture.emails().last();
        assertThat(email.to()).isEqualTo(INVITEE);
        assertThat(email.subject()).contains("مدرسة ألفا");
        assertThat(email.htmlBody()).contains("dir=\"rtl\"", url);

        assertThat(fixture.auditRows("invitation.sent"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "ok")
                        .containsEntry("actor_user_id", PLATFORM_ADMIN.id())
                        .containsEntry("platform_scope", true)
                        .containsEntry("tenant_id", ORG_A)
                        .containsEntry("target_type", "INVITATION")
                        .containsEntry("target_id", id));
        assertThat(fixture.auditRows("platform.access"))
                .extracting(audit -> audit.get("tenant_id"))
                .contains(ORG_A);
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(token, "new.owner"));
    }

    // AC-2: provider failure does not fail the request; invitation valid; emailFailed audited
    @Test
    void create_emailFails_201WithFailedDelivery_andEmailFailedAudit() {
        fixture.emails().failAll();

        MvcTestResult result = create(ORG_A, INVITEE, "fr");

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        assertThat(body.get("emailDelivery").asString()).isEqualTo("FAILED");
        assertThat(body.get("invitation").get("status").asString()).isEqualTo("PENDING");
        assertThat(fixture.auditRows("invitation.emailFailed"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "error")
                        .containsEntry("error_code", "mail.deliveryFailed"));
        assertThat(fixture.auditRows("invitation.sent")).hasSize(1);
    }

    // AC-2: one pending invitation per email and role (audited as error)
    @Test
    void create_alreadyPending_409() {
        create(ORG_A, INVITEE, "fr");

        assertProblem(create(ORG_A, INVITEE.toUpperCase(), "fr"), HttpStatus.CONFLICT, "invitation.alreadyPending");
        assertThat(fixture.auditRows("invitation.sent"))
                .extracting(audit -> audit.get("outcome"))
                .containsExactly("ok", "error");
    }

    // AC-2: only TRIAL / ACTIVE organizations
    @Test
    void create_suspendedOrg_409() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertProblem(create(ORG_A, INVITEE, "fr"), HttpStatus.CONFLICT, "invitation.organizationUnavailable");
        assertThat(fixture.emails().messages()).isEmpty();
    }

    @Test
    void create_unknownOrganization_404() {
        assertProblem(create(UUID.randomUUID(), INVITEE, "fr"), HttpStatus.NOT_FOUND, "organization.notFound");
    }

    @Test
    void create_invalidEmail_400() {
        MvcTestResult result = create(ORG_A, "not-an-email", "fr");

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString()).contains("validation.format");
    }

    // AC-12 (endpoint level)
    @Test
    void create_teacher_403() {
        assertProblem(
                mvc.post()
                        .uri(path(ORG_A))
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(TEACHER_A, ORG_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(Json.write(Map.of("email", INVITEE, "language", "fr", "role", "OWNER")))
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-6 list + tenant isolation: newest first, EXPIRED computed, other organizations invisible
    @Test
    void list_newestFirstWithComputedExpired_onlyThisOrganization() {
        InvitationFixture.Created expired = InvitationFixture.insert(
                fixture, ORG_A, "old@example.tn", "fr", java.time.Instant.now().minusSeconds(60));
        create(ORG_A, INVITEE, "fr");
        InvitationFixture.pending(fixture, ORG_B, "b@example.tn", "fr");

        JsonNode body = Json.body(mvc.get()
                .uri(path(ORG_A))
                .header(HttpHeaders.AUTHORIZATION, admin())
                .exchange());

        assertThat(body.get("page").get("totalElements").asLong()).isEqualTo(2);
        assertThat(body.get("content").get(0).get("email").asString()).isEqualTo(INVITEE);
        assertThat(body.get("content").get(1).get("id").asString())
                .isEqualTo(expired.id().toString());
        assertThat(body.get("content").get(1).get("status").asString()).isEqualTo("EXPIRED");
    }

    // AC-6: resend rotates the token (old link dies), new validity, sentCount + 1, email again
    @Test
    void resend_rotatesToken_oldLink404_newExpiry() {
        JsonNode created = Json.body(create(ORG_A, INVITEE, "fr"));
        String oldUrl = created.get("invitationUrl").asString();
        String id = created.get("invitation").get("id").asString();

        MvcTestResult result = mvc.post()
                .uri(path(ORG_A) + "/" + id + "/resend")
                .header(HttpHeaders.AUTHORIZATION, admin())
                .exchange();

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        String newUrl = body.get("invitationUrl").asString();
        assertThat(newUrl).isNotEqualTo(oldUrl);
        assertThat(body.get("invitation").get("sentCount").asInt()).isEqualTo(2);
        assertThat(java.time.OffsetDateTime.parse(
                        body.get("invitation").get("expiresAt").asString()))
                .isAfterOrEqualTo(java.time.OffsetDateTime.parse(
                        created.get("invitation").get("expiresAt").asString()));
        assertThat(preview(token(oldUrl))).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(Json.body(preview(token(newUrl))).get("state").asString()).isEqualTo("VALID");
        assertThat(fixture.emails().messages()).hasSize(2);
        assertThat(fixture.emails().last().htmlBody()).contains(newUrl);
        assertThat(fixture.auditRows("invitation.resent"))
                .singleElement()
                .satisfies(audit -> assertThat(audit).containsEntry("outcome", "ok"));
    }

    // AC-6: only pending invitations can be resent
    @Test
    void resend_accepted_409NotPending() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, INVITEE, "fr");
        InvitationFixture.markAccepted(fixture, invitation.id(), OWNER_A.id());

        assertProblem(
                mvc.post()
                        .uri(path(ORG_A) + "/" + invitation.id() + "/resend")
                        .header(HttpHeaders.AUTHORIZATION, admin())
                        .exchange(),
                HttpStatus.CONFLICT,
                "invitation.notPending");
    }

    // AC-6 + tenant isolation: an invitation of another organization is not found through this one
    @Test
    void resend_invitationOfOtherOrganization_404() {
        InvitationFixture.Created other = InvitationFixture.pending(fixture, ORG_B, INVITEE, "fr");

        assertProblem(
                mvc.post()
                        .uri(path(ORG_A) + "/" + other.id() + "/resend")
                        .header(HttpHeaders.AUTHORIZATION, admin())
                        .exchange(),
                HttpStatus.NOT_FOUND,
                "invitation.notFound");
    }

    // F-006 AC-8: the email's Keycloak account is OWNER of A -> OWNER of B refused, nothing stored or sent
    @Test
    void create_accountBoundToOtherOrganization_409NothingStoredOrSent_deniedAudit() {
        given(keycloakUserAdminClient.findUserIdByEmail(OWNER_A.email())).willReturn(Optional.of(OWNER_A.sub()));

        MvcTestResult result = create(ORG_B, OWNER_A.email(), "fr");

        assertProblem(result, HttpStatus.CONFLICT, "invitation.accountInOtherOrganization");
        assertThat(invitationCount(ORG_B)).isZero();
        assertThat(fixture.emails().messages()).isEmpty();
        assertThat(fixture.auditRows("invitation.sent"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "denied")
                        .containsEntry("error_code", "invitation.accountInOtherOrganization")
                        .containsEntry("tenant_id", ORG_B));
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of("owner.a"));
    }

    // F-006 AC-8 (ADR-0013 AC-2): a family-only account elsewhere cannot become staff here either
    @Test
    void create_familyAccountOfOtherOrganizations_409() {
        given(keycloakUserAdminClient.findUserIdByEmail(PARENT_AB.email())).willReturn(Optional.of(PARENT_AB.sub()));

        assertProblem(
                create(ORG_WITHOUT_MEMBERS, PARENT_AB.email(), "fr"),
                HttpStatus.CONFLICT,
                "invitation.accountInOtherOrganization");
        assertThat(fixture.emails().messages()).isEmpty();
    }

    // F-006 AC-9 / ADR-0013 AC-4: the account's own organization stays allowed
    @Test
    void create_accountOfSameOrganization_201() {
        given(keycloakUserAdminClient.findUserIdByEmail(TEACHER_A.email())).willReturn(Optional.of(TEACHER_A.sub()));

        assertThat(create(ORG_A, TEACHER_A.email(), "fr")).hasStatus(HttpStatus.CREATED);
    }

    // F-004 AC-22 (BUG-001): accepted once, still a member -> refused, nothing stored or sent
    @Test
    void create_alreadyMember_409NothingStoredOrSent() {
        given(keycloakUserAdminClient.findUserIdByEmail(OWNER_A.email())).willReturn(Optional.of(OWNER_A.sub()));

        assertProblem(create(ORG_A, OWNER_A.email(), "fr"), HttpStatus.CONFLICT, "invitation.alreadyMember");

        assertThat(invitationCount(ORG_A)).isZero();
        assertThat(fixture.emails().messages()).isEmpty();
        assertThat(fixture.auditRows("invitation.sent"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "error")
                        .containsEntry("error_code", "invitation.alreadyMember")
                        .containsEntry("tenant_id", ORG_A));
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of("owner.a"));
    }

    // F-004 AC-22: the access was removed -> a new invitation brings the person back
    @Test
    void create_memberWithRemovedAccess_201() {
        fixture.revokeMembership(MEMBERSHIP_OWNER_A);
        given(keycloakUserAdminClient.findUserIdByEmail(OWNER_A.email())).willReturn(Optional.of(OWNER_A.sub()));

        assertThat(create(ORG_A, OWNER_A.email(), "fr")).hasStatus(HttpStatus.CREATED);
        assertThat(fixture.emails().messages()).hasSize(1);
    }

    // F-004 AC-22: resend for a person who became a member meanwhile -> 409, link unchanged, no email
    @Test
    void resend_alreadyMember_409NoRotation() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, OWNER_A.email(), "fr");
        String hashBefore =
                (String) InvitationFixture.row(fixture, invitation.id()).get("token_hash");
        given(keycloakUserAdminClient.findUserIdByEmail(OWNER_A.email())).willReturn(Optional.of(OWNER_A.sub()));

        assertProblem(resend(ORG_A, invitation.id()), HttpStatus.CONFLICT, "invitation.alreadyMember");

        assertThat(InvitationFixture.row(fixture, invitation.id()))
                .containsEntry("token_hash", hashBefore)
                .containsEntry("sent_count", 1)
                .containsEntry("status", "PENDING");
        assertThat(fixture.emails().messages()).isEmpty();
    }

    // F-006 AC-9: no Keycloak account -> invited as today
    @Test
    void create_noKeycloakAccount_201() {
        given(keycloakUserAdminClient.findUserIdByEmail(anyString())).willReturn(Optional.empty());

        assertThat(create(ORG_B, INVITEE, "fr")).hasStatus(HttpStatus.CREATED);
        assertThat(fixture.emails().messages()).hasSize(1);
    }

    // F-006 AC-9: a Keycloak account that never signed in (no app_user) has no membership -> 201
    @Test
    void create_keycloakAccountWithoutAppUser_201() {
        given(keycloakUserAdminClient.findUserIdByEmail(INVITEE)).willReturn(Optional.of("kc-never-signed-in"));

        assertThat(create(ORG_B, INVITEE, "fr")).hasStatus(HttpStatus.CREATED);
    }

    // F-006 Gate 2 Q2: Keycloak unavailable -> fail closed 503, nothing stored or sent
    @Test
    void create_keycloakUnavailable_503NothingStored() {
        given(keycloakUserAdminClient.findUserIdByEmail(anyString()))
                .willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"));

        assertProblem(create(ORG_B, INVITEE, "fr"), HttpStatus.SERVICE_UNAVAILABLE, "identity.providerUnavailable");
        assertThat(invitationCount(ORG_B)).isZero();
        assertThat(fixture.emails().messages()).isEmpty();
    }

    // F-006 review: a closed organization is refused before any Keycloak call
    @Test
    void create_suspendedOrg_409WithoutKeycloakCall() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertProblem(create(ORG_A, INVITEE, "fr"), HttpStatus.CONFLICT, "invitation.organizationUnavailable");
        verifyNoInteractions(keycloakUserAdminClient);
    }

    // F-006 review: closed organization + Keycloak down -> 409 (not 503)
    @Test
    void create_suspendedOrgKeycloakDown_409NotUnavailable() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");
        given(keycloakUserAdminClient.findUserIdByEmail(anyString()))
                .willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"));

        assertProblem(create(ORG_A, INVITEE, "fr"), HttpStatus.CONFLICT, "invitation.organizationUnavailable");
        assertThat(fixture.emails().messages()).isEmpty();
    }

    // F-006 review: resend in a closed organization is refused before any Keycloak call
    @Test
    void resend_suspendedOrg_409WithoutKeycloakCall() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, INVITEE, "fr");
        fixture.setOrganizationStatus(ORG_B, "SUSPENDED");

        assertProblem(resend(ORG_B, invitation.id()), HttpStatus.CONFLICT, "invitation.organizationUnavailable");
        verifyNoInteractions(keycloakUserAdminClient);
        assertThat(InvitationFixture.row(fixture, invitation.id())).containsEntry("sent_count", 1);
    }

    // F-006 review: resend, closed organization + Keycloak down -> 409 (not 503)
    @Test
    void resend_suspendedOrgKeycloakDown_409NotUnavailable() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, INVITEE, "fr");
        fixture.setOrganizationStatus(ORG_B, "ARCHIVED");
        given(keycloakUserAdminClient.findUserIdByEmail(anyString()))
                .willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"));

        assertProblem(resend(ORG_B, invitation.id()), HttpStatus.CONFLICT, "invitation.organizationUnavailable");
        assertThat(fixture.emails().messages()).isEmpty();
    }

    // F-006 AC-8: resend for a now-bound account -> 409, token not rotated, no email, denied audit
    @Test
    void resend_accountBoundToOtherOrganization_409NoRotation() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, OWNER_A.email(), "fr");
        String hashBefore =
                (String) InvitationFixture.row(fixture, invitation.id()).get("token_hash");
        given(keycloakUserAdminClient.findUserIdByEmail(OWNER_A.email())).willReturn(Optional.of(OWNER_A.sub()));

        assertProblem(resend(ORG_B, invitation.id()), HttpStatus.CONFLICT, "invitation.accountInOtherOrganization");

        assertThat(InvitationFixture.row(fixture, invitation.id()))
                .containsEntry("token_hash", hashBefore)
                .containsEntry("sent_count", 1)
                .containsEntry("status", "PENDING");
        assertThat(fixture.emails().messages()).isEmpty();
        assertThat(fixture.auditRows("invitation.resent"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "denied")
                        .containsEntry("error_code", "invitation.accountInOtherOrganization"));
    }

    // F-006 Gate 2 Q2: resend with Keycloak unavailable -> 503, no rotation
    @Test
    void resend_keycloakUnavailable_503() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_B, INVITEE, "fr");
        given(keycloakUserAdminClient.findUserIdByEmail(anyString()))
                .willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"));

        assertProblem(resend(ORG_B, invitation.id()), HttpStatus.SERVICE_UNAVAILABLE, "identity.providerUnavailable");
        assertThat(InvitationFixture.row(fixture, invitation.id())).containsEntry("sent_count", 1);
        assertThat(fixture.emails().messages()).isEmpty();
    }

    // AC-6: revoke -> REVOKED, preview shows it, audited
    @Test
    void revoke_pending_200_thenPreviewRevoked() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, INVITEE, "fr");

        MvcTestResult result = revoke(invitation.id());

        assertThat(result).hasStatus(HttpStatus.OK);
        assertThat(Json.body(result).get("status").asString()).isEqualTo("REVOKED");
        assertThat(Json.body(result).get("revokedAt").isNull()).isFalse();
        assertThat(Json.body(preview(invitation.token())).get("state").asString())
                .isEqualTo("REVOKED");
        assertThat(InvitationFixture.row(fixture, invitation.id())).containsEntry("revoked_by", PLATFORM_ADMIN.id());
        assertThat(fixture.auditRows("invitation.revoked"))
                .singleElement()
                .satisfies(audit -> assertThat(audit).containsEntry("outcome", "ok"));
    }

    // AC-6
    @Test
    void revoke_twice_409() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, INVITEE, "fr");
        revoke(invitation.id());

        assertProblem(revoke(invitation.id()), HttpStatus.CONFLICT, "invitation.notPending");
    }

    private MvcTestResult create(UUID organizationId, String email, String language) {
        return mvc.post()
                .uri(path(organizationId))
                .header(HttpHeaders.AUTHORIZATION, admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(Map.of("email", email, "language", language, "role", "OWNER")))
                .exchange();
    }

    private MvcTestResult resend(UUID organizationId, UUID invitationId) {
        return mvc.post()
                .uri(path(organizationId) + "/" + invitationId + "/resend")
                .header(HttpHeaders.AUTHORIZATION, admin())
                .exchange();
    }

    private long invitationCount(UUID organizationId) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT count(*) FROM invitation WHERE tenant_id = ?")
                .param(organizationId)
                .query(Long.class)
                .single());
    }

    private MvcTestResult revoke(UUID invitationId) {
        return mvc.post()
                .uri(path(ORG_A) + "/" + invitationId + "/revoke")
                .header(HttpHeaders.AUTHORIZATION, admin())
                .exchange();
    }

    private MvcTestResult preview(String token) {
        return mvc.get().uri("/api/v1/invitations/{token}", token).exchange();
    }

    private static String token(String url) {
        return url.substring(url.lastIndexOf('/') + 1);
    }

    private static String path(UUID organizationId) {
        return "/api/v1/platform/organizations/" + organizationId + "/invitations";
    }

    private String admin() {
        return fixture.bearer(PLATFORM_ADMIN, null);
    }
}
