package com.myschool.identity.internal.web;

import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_AR;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_FR;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_B_NAME_FR;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** AC-10: GET /api/v1/me. */
@TenantIsolationTest
@RequiredArgsConstructor
class MeControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-10: user, active tenant (id, names), roles in it, switchable organizations; contract shape
    @Test
    void me_ownerA_returnsUserOrgARolesAndOrganizations() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_JSON)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json)
                            .extractingPath("$.user.id")
                            .isEqualTo(OWNER_A.id().toString());
                    assertThat(json).extractingPath("$.user.displayName").isEqualTo(OWNER_A.displayName());
                    assertThat(json).extractingPath("$.user.email").isEqualTo(OWNER_A.email());
                    assertThat(json).extractingPath("$.user.preferredLocale").isEqualTo("fr");
                    assertThat(json).extractingPath("$.user.platformAdmin").isEqualTo(false);
                    assertThat(json).extractingPath("$.activeTenant.id").isEqualTo(ORG_A.toString());
                    assertThat(json)
                            .extractingPath("$.activeTenant.legalNameFr")
                            .isEqualTo(ORG_A_NAME_FR);
                    assertThat(json)
                            .extractingPath("$.activeTenant.legalNameAr")
                            .isEqualTo(ORG_A_NAME_AR);
                    assertThat(json).extractingPath("$.activeTenant.status").isEqualTo("ACTIVE");
                    assertThat(json).extractingPath("$.roles").asArray().containsExactly("OWNER");
                    assertThat(json)
                            .extractingPath("$.organizations[*].id")
                            .asArray()
                            .containsExactly(ORG_A.toString());
                });
    }

    // AC-10: a user with memberships in A and B can switch between them (sorted by legalNameFr)
    @Test
    void me_parentInB_listsBothOrganizationsSortedAndRolesInB() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(PARENT_AB, ORG_B)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.activeTenant.id").isEqualTo(ORG_B.toString());
                    assertThat(json)
                            .extractingPath("$.activeTenant.legalNameAr")
                            .isNull();
                    assertThat(json).extractingPath("$.roles").asArray().containsExactly("PARENT");
                    assertThat(json)
                            .extractingPath("$.organizations[*].legalNameFr")
                            .asArray()
                            .containsExactly(ORG_A_NAME_FR, ORG_B_NAME_FR);
                });
    }

    // AC-10: stale/foreign tenant claim -> activeTenant null, no roles; organizations still offered
    @Test
    void me_staleTenantClaim_activeTenantNullAndNoRoles() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_B)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.activeTenant").isNull();
                    assertThat(json).extractingPath("$.roles").asArray().isEmpty();
                    assertThat(json)
                            .extractingPath("$.organizations[*].id")
                            .asArray()
                            .containsExactly(ORG_A.toString());
                });
    }

    // F-006 AC-10 / AC-12 (ADR-0013): a staff account belongs to one organization: no switcher
    @Test
    void me_teacherA_listsOnlyOrganizationA() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(TEACHER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.roles").asArray().containsExactly("TEACHER");
                    assertThat(json)
                            .extractingPath("$.organizations[*].id")
                            .asArray()
                            .containsExactly(ORG_A.toString());
                });
    }

    // tenant isolation: tenant B's owner never sees organization A
    @Test
    void me_ownerB_doesNotSeeOrganizationA() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_B, ORG_B)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .extractingPath("$.organizations[*].id")
                .asArray()
                .containsExactly(ORG_B.toString());
    }

    // F-004 AC-11: the owner of the active organization gets the plan (expiry banner); others do not
    @Test
    void me_ownerOfActiveTenant_hasPlan_nonOwner_null() {
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json)
                            .extractingPath("$.activeTenantPlan.maxStudents")
                            .isEqualTo(300);
                    assertThat(json)
                            .extractingPath("$.activeTenantPlan.expiresOn")
                            .isEqualTo("2027-09-30");
                });
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(TEACHER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .extractingPath("$.activeTenantPlan")
                .isNull();
    }

    @Test
    void me_noToken_401() {
        assertThat(mvc.get().uri("/api/v1/me")).hasStatus(HttpStatus.UNAUTHORIZED);
    }

    // F-102 design 9.2 (Gate 2 Q4): establishments of the staff grants, oldest first; family roles none
    @Test
    void me_establishments_perStaffGrant() {
        fixture.withEstablishments();

        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json)
                            .extractingPath("$.establishments[*].id")
                            .asArray()
                            .containsExactly(ESTABLISHMENT_A1.toString(), ESTABLISHMENT_A2.toString());
                    assertThat(json)
                            .extractingPath("$.establishments[0].nameFr")
                            .isEqualTo("Alpha Primaire");
                    assertThat(json)
                            .extractingPath("$.establishments[*].roles")
                            .asArray()
                            .containsExactly(List.of("OWNER"), List.of("OWNER"));
                });
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(DIRECTOR_A1, ORG_A)))
                .bodyJson()
                .extractingPath("$.establishments[*].id")
                .asArray()
                .containsExactly(ESTABLISHMENT_A1.toString());
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(PARENT_AB, ORG_A)))
                .bodyJson()
                .extractingPath("$.establishments")
                .asArray()
                .isEmpty();
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, null)))
                .bodyJson()
                .extractingPath("$.establishments")
                .asArray()
                .isEmpty();
    }

    // review #6: each establishment carries the caller's staff roles there (registration needs a W role)
    @Test
    void me_establishments_rolesPerEstablishment() {
        fixture.withEstablishments();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO membership (id, tenant_id, user_id, role, establishment_id)"
                        + " VALUES (?, ?, ?, 'ACCOUNTANT', ?)")
                .params(UUID.randomUUID(), ORG_A, SECRETARY_A1.id(), ESTABLISHMENT_A2)
                .update());

        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(SECRETARY_A1, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json)
                            .extractingPath("$.establishments[*].id")
                            .asArray()
                            .containsExactly(ESTABLISHMENT_A1.toString(), ESTABLISHMENT_A2.toString());
                    assertThat(json)
                            .extractingPath("$.establishments[*].roles")
                            .asArray()
                            .containsExactly(List.of("SECRETARY"), List.of("ACCOUNTANT"));
                });
        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(ACCOUNTANT_A1, ORG_A)))
                .bodyJson()
                .extractingPath("$.establishments[0].roles")
                .asArray()
                .containsExactly("ACCOUNTANT");
    }
}
