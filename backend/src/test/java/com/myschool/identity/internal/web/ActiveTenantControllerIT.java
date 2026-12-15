package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.TEACHER_AB;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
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

/** AC-11: POST /api/v1/me/active-tenant. Keycloak itself is covered by KeycloakRealmIT. */
@TenantIsolationTest
@RequiredArgsConstructor
class ActiveTenantControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-11: member -> 204, attribute recorded for the user's Keycloak subject
    @Test
    void setActiveTenant_member_204AndKeycloakUpdated() {
        assertThat(post(fixture.bearer(TEACHER_AB, ORG_A), body(ORG_B))).hasStatus(HttpStatus.NO_CONTENT);

        verify(keycloakUserAdminClient).setActiveTenant(TEACHER_AB.id(), TEACHER_AB.sub(), ORG_B);
    }

    // AC-11: tenant-optional: works without a tenant claim (first login)
    @Test
    void setActiveTenant_noTenantClaim_204() {
        assertThat(post(fixture.bearer(OWNER_A, null), body(ORG_A))).hasStatus(HttpStatus.NO_CONTENT);

        verify(keycloakUserAdminClient).setActiveTenant(OWNER_A.id(), OWNER_A.sub(), ORG_A);
    }

    // AC-11: non-member -> 403 tenant.forbidden, Keycloak not called (tenant isolation)
    @Test
    void setActiveTenant_nonMember_403TenantForbiddenWithoutKeycloakCall() {
        assertProblem(post(fixture.bearer(OWNER_A, ORG_A), body(ORG_B)), HttpStatus.FORBIDDEN, "tenant.forbidden");
        assertProblem(
                post(fixture.bearer(OWNER_A, ORG_A), body(ORG_WITHOUT_MEMBERS)),
                HttpStatus.FORBIDDEN,
                "tenant.forbidden");
        assertProblem(
                post(fixture.bearer(OWNER_A, ORG_A), body(UUID.randomUUID())),
                HttpStatus.FORBIDDEN,
                "tenant.forbidden");

        verifyNoInteractions(keycloakUserAdminClient);
    }

    // AC-11: revoked membership is not a switch target
    @Test
    void setActiveTenant_revokedMembership_403() {
        fixture.revokeMembership(TenantFixture.MEMBERSHIP_TEACHER_B);

        assertProblem(post(fixture.bearer(TEACHER_AB, ORG_A), body(ORG_B)), HttpStatus.FORBIDDEN, "tenant.forbidden");
        verifyNoInteractions(keycloakUserAdminClient);
    }

    // AC-11: Keycloak failure -> 503 identity.providerUnavailable
    @Test
    void setActiveTenant_keycloakUnavailable_503() {
        willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"))
                .given(keycloakUserAdminClient)
                .setActiveTenant(any(), anyString(), any());

        assertProblem(
                post(fixture.bearer(TEACHER_AB, ORG_A), body(ORG_B)),
                HttpStatus.SERVICE_UNAVAILABLE,
                "identity.providerUnavailable");
    }

    // AC-11: validation error -> 400 request.invalid with field errors
    @Test
    void setActiveTenant_missingOrganizationId_400RequestInvalid() {
        MvcTestResult result = post(fixture.bearer(TEACHER_AB, ORG_A), "{}");

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(result).bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.errors[0].field").isEqualTo("organizationId");
            assertThat(json).extractingPath("$.errors[0].code").isEqualTo("validation.required");
        });
        verifyNoInteractions(keycloakUserAdminClient);
    }

    // malformed body -> 400 request.malformed
    @Test
    void setActiveTenant_malformedUuid_400RequestMalformed() {
        assertProblem(
                post(fixture.bearer(TEACHER_AB, ORG_A), "{\"organizationId\":\"nope\"}"),
                HttpStatus.BAD_REQUEST,
                "request.malformed");
    }

    @Test
    void setActiveTenant_noToken_401() {
        assertProblem(
                mvc.post()
                        .uri("/api/v1/me/active-tenant")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(ORG_A))
                        .exchange(),
                HttpStatus.UNAUTHORIZED,
                "auth.unauthenticated");
    }

    private MvcTestResult post(String authorization, String body) {
        return mvc.post()
                .uri("/api/v1/me/active-tenant")
                .header(HttpHeaders.AUTHORIZATION, authorization)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .exchange();
    }

    private static String body(UUID organizationId) {
        return "{\"organizationId\":\"" + organizationId + "\"}";
    }
}
