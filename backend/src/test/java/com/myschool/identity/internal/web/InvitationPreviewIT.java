package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_AR;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_FR;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-004 AC-5: public invitation preview; the organization is revealed only for a VALID link. */
@TenantIsolationTest
@RequiredArgsConstructor
class InvitationPreviewIT {

    private static final String EMAIL = "invitee@example.tn";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-5: valid link without a session -> organization names, role, language, expiry
    @Test
    void preview_valid_showsOrganization() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "ar");

        JsonNode body = Json.body(preview(invitation.token()));

        assertThat(body.get("state").asString()).isEqualTo("VALID");
        assertThat(body.get("role").asString()).isEqualTo("OWNER");
        assertThat(body.get("language").asString()).isEqualTo("ar");
        assertThat(body.get("organization").get("legalNameFr").asString()).isEqualTo(ORG_A_NAME_FR);
        assertThat(body.get("organization").get("legalNameAr").asString()).isEqualTo(ORG_A_NAME_AR);
        assertThat(body.get("expiresAt").isNull()).isFalse();
        assertThat(body.toString()).doesNotContain(EMAIL);
    }

    // AC-5: expired
    @Test
    void preview_expired_stateExpiredWithoutOrganization() {
        InvitationFixture.Created invitation = InvitationFixture.insert(
                fixture, ORG_A, EMAIL, "fr", Instant.now().minusSeconds(1));

        assertHidden(Json.body(preview(invitation.token())), "EXPIRED");
    }

    // AC-5: already used
    @Test
    void preview_accepted_stateAcceptedWithoutOrganization() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        InvitationFixture.markAccepted(fixture, invitation.id(), OWNER_A.id());

        assertHidden(Json.body(preview(invitation.token())), "ACCEPTED");
    }

    // AC-5 / AC-6: revoked
    @Test
    void preview_revoked_stateRevokedWithoutOrganization() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        InvitationFixture.revoke(fixture, invitation.id());

        assertHidden(Json.body(preview(invitation.token())), "REVOKED");
    }

    // AC-5 / AC-8: suspended (or archived) organization
    @Test
    void preview_suspendedOrganization_stateUnavailableWithoutOrganization() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertHidden(Json.body(preview(invitation.token())), "ORGANIZATION_UNAVAILABLE");
    }

    // AC-5: malformed and unknown tokens are the same 404; the token never appears in the problem
    @Test
    void preview_malformedOrUnknown_404WithMaskedInstance() throws Exception {
        String unknown = InvitationFixture.newToken();

        MvcTestResult unknownResult = preview(unknown);
        assertProblem(unknownResult, HttpStatus.NOT_FOUND, "invitation.notFound");
        assertThat(Json.body(unknownResult).get("instance").asString()).isEqualTo("/api/v1/invitations/:token");
        assertThat(unknownResult.getResponse().getContentAsString()).doesNotContain(unknown);
        assertProblem(preview("short"), HttpStatus.NOT_FOUND, "invitation.notFound");
        assertProblem(preview("a".repeat(42) + "="), HttpStatus.NOT_FOUND, "invitation.notFound");
    }

    private static void assertHidden(JsonNode body, String state) {
        assertThat(body.get("state").asString()).isEqualTo(state);
        assertThat(body.path("organization").isMissingNode()
                        || body.get("organization").isNull())
                .isTrue();
        assertThat(body.path("expiresAt").isMissingNode()
                        || body.get("expiresAt").isNull())
                .isTrue();
    }

    private MvcTestResult preview(String token) {
        return mvc.get().uri("/api/v1/invitations/{token}", token).exchange();
    }
}
