package com.myschool.identity.internal.security;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_A;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantProbeController;
import com.myschool.testsupport.TestJwtIssuer;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** AC-2: tenant resolution from the JWT claim only; 403 tenant.missing / tenant.forbidden. */
@TenantIsolationTest
@RequiredArgsConstructor
class TenantResolutionIT {

    private final TenantFixture fixture;
    private final TestJwtIssuer jwtIssuer;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-2
    @Test
    void probe_noTenantClaim_403TenantMissing() {
        assertProblem(probe(fixture.bearer(OWNER_A, null)), HttpStatus.FORBIDDEN, "tenant.missing");
    }

    // AC-2
    @Test
    void probe_tenantWithoutMembership_403TenantForbidden() {
        assertProblem(probe(fixture.bearer(OWNER_A, ORG_B)), HttpStatus.FORBIDDEN, "tenant.forbidden");
    }

    // AC-2
    @Test
    void probe_revokedMembership_403TenantForbidden() {
        fixture.revokeMembership(MEMBERSHIP_OWNER_A);

        assertProblem(probe(fixture.bearer(OWNER_A, ORG_A)), HttpStatus.FORBIDDEN, "tenant.forbidden");
    }

    // AC-2: a malformed claim is treated as absent
    @Test
    void probe_malformedTenantClaim_403TenantMissing() {
        String token = jwtIssuer.token(claims -> claims.subject(OWNER_A.sub()).claim("tenant_id", "not-a-uuid"));

        assertProblem(probe("Bearer " + token), HttpStatus.FORBIDDEN, "tenant.missing");
    }

    // AC-2 / design 5.2: no implicit bypass for PLATFORM_ADMIN on tenant endpoints
    @Test
    void probe_platformAdminWithoutTenant_403TenantMissing() {
        assertProblem(probe(fixture.bearer(PLATFORM_ADMIN, null)), HttpStatus.FORBIDDEN, "tenant.missing");
    }

    // AC-1: tenant comes only from the claim, never from a header or query parameter
    @Test
    void probe_tenantInHeaderOrQuery_ignored() {
        assertThat(mvc.get()
                        .uri(TenantProbeController.PATH + "?tenant_id=" + ORG_A)
                        .header("X-Tenant-Id", ORG_A.toString())
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, null)))
                .hasStatus(HttpStatus.FORBIDDEN)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("tenant.missing");
    }

    // AC-2: /me is tenant-optional
    @Test
    void me_noTenantClaim_200() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, null)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .extractingPath("$.activeTenant")
                .isNull();
    }

    // AC-2 + tenant isolation: each owner's request sees only its own tenant's rows
    @Test
    void probe_member_200WithItsTenant() {
        assertThat(probe(fixture.bearer(OWNER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.tenantId").isEqualTo(ORG_A.toString());
                    assertThat(json)
                            .extractingPath("$.membershipTenantIds")
                            .asArray()
                            .isNotEmpty()
                            .containsOnly(ORG_A.toString());
                });
        assertThat(probe(fixture.bearer(OWNER_B, ORG_B)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.tenantId").isEqualTo(ORG_B.toString());
                    assertThat(json)
                            .extractingPath("$.membershipTenantIds")
                            .asArray()
                            .isNotEmpty()
                            .containsOnly(ORG_B.toString());
                });
    }

    private MvcTestResult probe(String authorization) {
        return mvc.get()
                .uri(TenantProbeController.PATH)
                .header(HttpHeaders.AUTHORIZATION, authorization)
                .exchange();
    }
}
