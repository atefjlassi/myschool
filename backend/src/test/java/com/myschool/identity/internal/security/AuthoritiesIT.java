package com.myschool.identity.internal.security;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_AB;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantProbeController;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** AC-9: authorities from active memberships in the token's tenant; @PreAuthorize("hasRole('OWNER')") works. */
@TenantIsolationTest
@RequiredArgsConstructor
class AuthoritiesIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-9
    @Test
    void probe_ownerOfTenant_200() {
        assertThat(mvc.get()
                        .uri(TenantProbeController.PATH)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_B, ORG_B)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .extractingPath("$.membershipTenantIds")
                .asArray()
                .hasSize(3)
                .containsOnly(ORG_B.toString());
    }

    // AC-9: member, but not OWNER -> 403 auth.forbidden
    @Test
    void probe_secretary_403AuthForbidden() {
        assertProblem(
                mvc.get()
                        .uri(TenantProbeController.PATH)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(SECRETARY_B, ORG_B))
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-9: roles are per tenant: the teacher is TEACHER in A, not OWNER anywhere
    @Test
    void probe_teacherInA_403AuthForbidden() {
        assertProblem(
                mvc.get()
                        .uri(TenantProbeController.PATH)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(TEACHER_AB, ORG_A))
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-9: PLATFORM_ADMIN comes from the Keycloak realm role, with no membership roles
    @Test
    void me_platformAdmin_flaggedFromRealmRoleWithoutRoles() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(PLATFORM_ADMIN, null)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.user.platformAdmin").isEqualTo(true);
                    assertThat(json).extractingPath("$.roles").asArray().isEmpty();
                });
    }

    // AC-9: a realm role cannot be faked through membership roles and vice versa
    @Test
    void me_owner_notPlatformAdmin() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.user.platformAdmin").isEqualTo(false);
                    assertThat(json).extractingPath("$.roles").asArray().containsExactly("OWNER");
                });
    }
}
