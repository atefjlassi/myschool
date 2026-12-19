package com.myschool.identity.internal.security;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantProbeController;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** F-004 AC-8: a SUSPENDED organization is read-only for its tenant users. */
@TenantIsolationTest
@RequiredArgsConstructor
class SuspendedOrganizationIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    /** PUT /me/preferred-locale writes the Keycloak locale first (F-007, fail closed). */
    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-8: writes -> 403 organization.suspended; reads still work
    @Test
    void suspended_writeProbe403_readProbe200() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertProblem(write(OWNER_A, ORG_A), HttpStatus.FORBIDDEN, "organization.suspended");
        assertThat(mvc.get()
                        .uri(TenantProbeController.PATH)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A)))
                .hasStatus(HttpStatus.OK);
    }

    // AC-8: /me/** is not a tenant write (user preference), and other organizations are unaffected
    @Test
    void suspended_preferredLocaleAndOtherTenant_unaffected() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertThat(mvc.put()
                        .uri("/api/v1/me/preferred-locale")
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"locale\":\"ar\"}"))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(write(OWNER_B, ORG_B)).hasStatus(HttpStatus.OK);
    }

    // AC-8 / design 5.2: the status cache is evicted on change in the same instance
    @Test
    void statusChangedThroughConsole_cacheEvicted_writesRefusedImmediately() {
        assertThat(write(OWNER_A, ORG_A)).hasStatus(HttpStatus.OK); // caches ACTIVE

        MvcTestResult suspended = mvc.post()
                .uri("/api/v1/platform/organizations/" + ORG_A + "/status")
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(PLATFORM_ADMIN, null))
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(Map.of("status", "SUSPENDED", "version", 0)))
                .exchange();
        assertThat(suspended).hasStatus(HttpStatus.OK);

        assertProblem(write(OWNER_A, ORG_A), HttpStatus.FORBIDDEN, "organization.suspended");

        mvc.post()
                .uri("/api/v1/platform/organizations/" + ORG_A + "/status")
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(PLATFORM_ADMIN, null))
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(Map.of("status", "ACTIVE", "version", 1)))
                .exchange();
        assertThat(write(OWNER_A, ORG_A)).hasStatus(HttpStatus.OK);
    }

    private MvcTestResult write(TenantFixture.TestUser user, java.util.UUID tenant) {
        return mvc.post()
                .uri(TenantProbeController.PATH)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant))
                .exchange();
    }
}
