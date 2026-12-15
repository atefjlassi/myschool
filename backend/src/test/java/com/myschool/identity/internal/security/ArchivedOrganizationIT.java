package com.myschool.identity.internal.security;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.TEACHER_AB;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantProbeController;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-004 AC-9: an ARCHIVED organization can never be the active tenant; its data is kept. */
@TenantIsolationTest
@RequiredArgsConstructor
class ArchivedOrganizationIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.setOrganizationStatus(ORG_A, "ARCHIVED");
    }

    // AC-9: /me excludes it and has no active tenant even if the claim points to it
    @Test
    void me_claimOnArchived_activeTenantNullAndExcluded() {
        JsonNode owner = Json.body(mvc.get()
                .uri("/api/v1/me")
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A))
                .exchange());
        JsonNode teacher = Json.body(mvc.get()
                .uri("/api/v1/me")
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(TEACHER_AB, ORG_A))
                .exchange());

        assertThat(owner.get("activeTenant").isNull()).isTrue();
        assertThat(owner.get("roles").size()).isZero();
        assertThat(owner.get("organizations").size()).isZero();
        assertThat(teacher.get("organizations").findValuesAsString("id")).containsExactly(ORG_B.toString());
    }

    // AC-9: tenant endpoints refuse it
    @Test
    void tenantEndpoint_archivedClaim_403Archived() {
        assertProblem(
                mvc.get()
                        .uri(TenantProbeController.PATH)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A))
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "organization.archived");
    }

    // AC-9: cannot switch to it; Keycloak not called
    @Test
    void setActiveTenant_archived_403AndKeycloakNotCalled() {
        assertProblem(
                mvc.post()
                        .uri("/api/v1/me/active-tenant")
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(TEACHER_AB, ORG_B))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"organizationId\":\"" + ORG_A + "\"}")
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "organization.archived");
        verifyNoInteractions(keycloakUserAdminClient);
    }

    // AC-9: data is kept
    @Test
    void archived_rows_stillPresent() {
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM membership WHERE tenant_id = ?")
                        .param(ORG_A)
                        .query(Long.class)
                        .single()))
                .isEqualTo(2);
    }
}
