package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.HashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-101 step 1 / AC-9, AC-10 / design 6.1, 9: the owner's organization profile endpoint. */
@TenantIsolationTest
@RequiredArgsConstructor
class OrganizationProfileIT {

    private static final String PROFILE = "/api/v1/organization";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;

    @BeforeEach
    void setUp() {
        fixture.reset();
        api = new ApiCalls(mvc, fixture);
    }

    // Step 1: the token's organization; a DIRECTOR may read it
    @Test
    void get_ownerAndDirector_tokensOrganization() {
        fixture.withEstablishments();

        JsonNode profile = Json.body(api.get(PROFILE, OWNER_A, ORG_A));
        assertThat(profile.get("id").asString()).isEqualTo(ORG_A.toString());
        assertThat(profile.get("legalNameFr").asString()).isEqualTo(TenantFixture.ORG_A_NAME_FR);
        assertThat(profile.get("status").asString()).isEqualTo("ACTIVE");
        assertThat(api.get(PROFILE, DIRECTOR_A1, ORG_A)).hasStatusOk();
        assertProblem(api.get(PROFILE, TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // Design 6.1: merge PATCH of the legal/contact subset; platform-only fields in the body are ignored;
    // audited organization.updated outside platform scope
    @Test
    void update_owner_subsetOnlyAndAudited() {
        Map<String, Object> patch = new HashMap<>();
        patch.put("version", 0);
        patch.put("legalNameAr", "  مدرسة ألفا الجديدة ");
        patch.put("taxId", "1234567a/a/m/000");
        patch.put("email", "Contact@Alpha.TN");
        patch.put("addressFr", null);
        patch.put("legalNameFr", "Hijack");
        patch.put("slug", "hijack");
        patch.put("status", "ARCHIVED");
        patch.put("planMaxStudents", 99999);

        MvcTestResult result = api.patch(PROFILE, patch, OWNER_A, ORG_A);

        assertThat(result).hasStatusOk();
        JsonNode body = Json.body(result);
        assertThat(body.get("legalNameAr").asString()).isEqualTo("مدرسة ألفا الجديدة");
        assertThat(body.get("taxId").asString()).isEqualTo("1234567A/A/M/000");
        assertThat(body.get("email").asString()).isEqualTo("contact@alpha.tn");
        assertThat(body.get("legalNameFr").asString()).isEqualTo(TenantFixture.ORG_A_NAME_FR);
        assertThat(body.get("version").asLong()).isEqualTo(1);
        Map<String, Object> row = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT slug, status, plan_max_students, legal_name_fr FROM organization WHERE id = ?")
                .param(ORG_A)
                .query()
                .singleRow());
        assertThat(row)
                .containsEntry("status", "ACTIVE")
                .containsEntry("plan_max_students", 300)
                .containsEntry("legal_name_fr", TenantFixture.ORG_A_NAME_FR);
        assertThat((String) row.get("slug")).isNotEqualTo("hijack");
        assertThat(fixture.auditRows("organization.updated"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "ok")
                        .containsEntry("platform_scope", false)
                        .containsEntry("tenant_id", ORG_A)
                        .containsEntry("actor_user_id", OWNER_A.id()));
    }

    // Design 6.1: validation of the F-004 rules (phone E.164 by the contract, tax id format by the service)
    @Test
    void update_invalidFields_400() {
        assertProblem(
                api.patch(PROFILE, Map.of("version", 0, "phone", "71 000 000"), OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        assertProblem(
                api.patch(PROFILE, Map.of("version", 0, "taxId", "#bad#"), OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        assertProblem(
                api.patch(PROFILE, Map.of("taxId", "1"), OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    // AC-10: only OWNER edits the organization
    @Test
    void update_director_403() {
        fixture.withEstablishments();

        assertProblem(
                api.patch(PROFILE, Map.of("version", 0, "legalNameAr", "x"), DIRECTOR_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // F-004 AC-8: writes on a suspended organization are refused by the tenant filter
    @Test
    void update_suspendedOrganization_403Suspended() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertProblem(
                api.patch(PROFILE, Map.of("version", 0, "legalNameAr", "x"), OWNER_A, ORG_A),
                HttpStatus.FORBIDDEN,
                "organization.suspended");
        assertThat(api.get(PROFILE, OWNER_A, ORG_A)).hasStatusOk();
    }

    // Design 10: owner and platform admin share the version; the second writer gets 409
    @Test
    void update_ownerAfterAdmin_staleVersion409() {
        assertThat(api.patch(
                        "/api/v1/platform/organizations/" + ORG_A,
                        Map.of("version", 0, "addressFr", "Sfax"),
                        PLATFORM_ADMIN,
                        null))
                .hasStatusOk();

        assertProblem(
                api.patch(PROFILE, Map.of("version", 0, "addressFr", "Tunis"), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertThat(fixture.auditRows("organization.updated"))
                .extracting(row -> row.get("outcome") + ":" + row.get("platform_scope"))
                .containsExactly("ok:true", "error:false");
    }

    // AC-12: the profile is always the token's tenant
    @Test
    void get_ownerOfB_seesB() {
        assertThat(Json.body(api.get(PROFILE, TenantFixture.OWNER_B, ORG_B))
                        .get("id")
                        .asString())
                .isEqualTo(ORG_B.toString());
    }
}
