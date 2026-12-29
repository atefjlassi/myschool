package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-004 AC-1, AC-7, AC-13, AC-19: organization create / update / status change from the console. */
@TenantIsolationTest
@RequiredArgsConstructor
class PlatformOrganizationControllerIT {

    private static final String BASE = "/api/v1/platform/organizations";
    private static final String PHONE = "+21671234567";
    private static final String EMAIL = "Contact@Oliviers.TN";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-1 + AC-13: TRIAL, unique slug, Location; audited with the admin's identity in platform scope
    @Test
    void create_valid_201TrialWithSlug() {
        MvcTestResult result = create(validBody("École Les Oliviers"));

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        UUID id = UUID.fromString(body.get("id").asString());
        assertThat(result.getResponse().getHeader(HttpHeaders.LOCATION)).isEqualTo(BASE + "/" + id);
        assertThat(body.get("status").asString()).isEqualTo("TRIAL");
        assertThat(body.get("slug").asString()).isEqualTo("ecole-les-oliviers");
        assertThat(body.get("legalNameAr").asString()).isEqualTo("مدرسة الزياتين");
        assertThat(body.get("phone").asString()).isEqualTo(PHONE);
        assertThat(body.get("email").asString()).isEqualTo("contact@oliviers.tn");
        assertThat(body.get("taxId").asString()).isEqualTo("1234567A/A/M/000");
        assertThat(body.get("planMaxStudents").asInt()).isEqualTo(300);
        assertThat(body.get("planExpiresOn").asString()).isEqualTo("2027-09-30");
        assertThat(body.get("activeStudents").asInt()).isZero();
        assertThat(body.get("version").asLong()).isZero();
        assertThat(body.get("allowedTransitions").toString()).contains("ACTIVE", "SUSPENDED");

        List<Map<String, Object>> created = fixture.auditRows("organization.created");
        assertThat(created).hasSize(1);
        assertThat(created.getFirst())
                .containsEntry("outcome", "ok")
                .containsEntry("actor_type", "USER")
                .containsEntry("actor_user_id", PLATFORM_ADMIN.id())
                .containsEntry("platform_scope", true)
                .containsEntry("tenant_id", id)
                .containsEntry("target_type", "ORGANIZATION")
                .containsEntry("target_id", id);
        assertThat(fixture.auditRows("platform.access"))
                .extracting(row -> row.get("outcome"))
                .containsExactly("started", "ok");
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(PHONE, "École"));
    }

    // AC-1: same legal name twice -> numeric suffix
    @Test
    void create_duplicateName_slugSuffixed() {
        create(validBody("École Les Oliviers"));
        MvcTestResult second = create(validBody("Ecole les oliviers"));

        assertThat(second).hasStatus(HttpStatus.CREATED);
        assertThat(Json.body(second).get("slug").asString()).isEqualTo("ecole-les-oliviers-2");
    }

    // AC-1: phone is required
    @Test
    void create_missingPhone_400() {
        Map<String, Object> body = validBody("École Sans Téléphone");
        body.remove("phone");

        MvcTestResult result = create(body);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains("\"field\":\"phone\"")
                .contains("validation.required");
        assertThat(fixture.auditRows("organization.created")).isEmpty();
    }

    // AC-1: E.164 phone, field code validation.format; too long name -> validation.tooLong
    @Test
    void create_invalidPhoneAndLongName_400WithFieldCodes() {
        Map<String, Object> body = validBody("x".repeat(201));
        body.put("phone", "71 000 000");

        MvcTestResult result = create(body);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains("validation.format")
                .contains("validation.tooLong");
    }

    // AC-12 (endpoint level): a tenant user cannot create organizations
    @Test
    void create_teacher_403() {
        assertProblem(
                mvc.post()
                        .uri(BASE)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(TEACHER_A, ORG_A))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(Json.write(validBody("École X")))
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-1: merge-patch: absent = unchanged, null clears; audited
    @Test
    void update_mergePatch_absentUnchangedNullClears() {
        JsonNode created = Json.body(create(validBody("École Patch")));
        String id = created.get("id").asString();

        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("version", 0);
        patch.put("addressFr", null);
        patch.put("legalNameAr", "مدرسة جديدة");
        MvcTestResult result = patch(id, patch);

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        assertThat(body.get("addressFr").isNull()).isTrue();
        assertThat(body.get("legalNameAr").asString()).isEqualTo("مدرسة جديدة");
        assertThat(body.get("email").asString()).isEqualTo("contact@oliviers.tn");
        assertThat(body.get("phone").asString()).isEqualTo(PHONE);
        assertThat(body.get("version").asLong()).isEqualTo(1);
        assertThat(fixture.auditRows("organization.updated"))
                .singleElement()
                .satisfies(row -> assertThat(row).containsEntry("outcome", "ok"));
    }

    // AC-1: a required property cannot be cleared
    @Test
    void update_nullRequiredProperty_400() {
        String id = Json.body(create(validBody("École Null"))).get("id").asString();
        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("version", 0);
        patch.put("phone", null);

        assertProblem(patch(id, patch), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    // AC-1 business rule: slug editable only while TRIAL
    @Test
    void update_slugWhileTrial_200_thenAfterActivation_409SlugLocked() {
        String id = Json.body(create(validBody("École Slug"))).get("id").asString();

        assertThat(Json.body(patch(id, Map.of("version", 0, "slug", "ecole-slug-tn")))
                        .get("slug")
                        .asString())
                .isEqualTo("ecole-slug-tn");
        assertThat(changeStatus(id, "ACTIVE", 1)).hasStatus(HttpStatus.OK);

        assertProblem(
                patch(id, Map.of("version", 2, "slug", "autre-slug")), HttpStatus.CONFLICT, "organization.slugLocked");
    }

    // AC-1: slug collision on edit
    @Test
    void update_slugOfAnother_409SlugTaken() {
        create(validBody("École Une"));
        String id = Json.body(create(validBody("École Deux"))).get("id").asString();

        assertProblem(
                patch(id, Map.of("version", 0, "slug", "ecole-une")), HttpStatus.CONFLICT, "organization.slugTaken");
    }

    // optimistic locking
    @Test
    void update_staleVersion_409ResourceConflict() {
        String id = Json.body(create(validBody("École Version"))).get("id").asString();

        assertProblem(patch(id, Map.of("version", 5, "legalNameFr", "X")), HttpStatus.CONFLICT, "resource.conflict");
    }

    // design 5.1: an archived organization is read-only
    @Test
    void update_archived_409ReadOnly() {
        fixture.setOrganizationStatus(ORG_A, "ARCHIVED");

        assertProblem(
                patch(ORG_A.toString(), Map.of("version", 0, "legalNameFr", "X")),
                HttpStatus.CONFLICT,
                "organization.readOnly");
    }

    // AC-7 + AC-13: allowed transition, audited with the transition label, allowedTransitions updated
    @Test
    void changeStatus_trialToActive_200AndAudited() {
        String id = Json.body(create(validBody("École Statut"))).get("id").asString();

        MvcTestResult result = changeStatus(id, "ACTIVE", 0);

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        assertThat(body.get("status").asString()).isEqualTo("ACTIVE");
        assertThat(body.get("allowedTransitions").toString()).isEqualTo("[\"SUSPENDED\"]");
        assertThat(fixture.auditRows("organization.statusChanged"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "ok")
                        .containsEntry("reason", "TRIAL->ACTIVE")
                        .containsEntry("actor_user_id", PLATFORM_ADMIN.id())
                        .containsEntry("platform_scope", true));
    }

    // AC-7 + AC-19: invalid transition -> 409, audited as error (survives the rollback), status unchanged
    @Test
    void changeStatus_invalid_409InvalidTransition_auditError() {
        String id = Json.body(create(validBody("École Invalide"))).get("id").asString();

        assertProblem(changeStatus(id, "ARCHIVED", 0), HttpStatus.CONFLICT, "organization.invalidTransition");

        assertThat(fixture.auditRows("organization.statusChanged"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "error")
                        .containsEntry("error_code", "organization.invalidTransition")
                        .containsEntry("tenant_id", UUID.fromString(id)));
        assertThat(Json.body(get(id)).get("status").asString()).isEqualTo("TRIAL");
    }

    // AC-7: same status is not a transition
    @Test
    void changeStatus_sameStatus_409InvalidTransition() {
        String id = Json.body(create(validBody("École Même"))).get("id").asString();

        assertProblem(changeStatus(id, "TRIAL", 0), HttpStatus.CONFLICT, "organization.invalidTransition");
    }

    // AC-7: stale version
    @Test
    void changeStatus_staleVersion_409ResourceConflict() {
        String id = Json.body(create(validBody("École Stale"))).get("id").asString();

        assertProblem(changeStatus(id, "ACTIVE", 3), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(fixture.auditRows("organization.statusChanged"))
                .singleElement()
                .satisfies(row -> assertThat(row).containsEntry("error_code", "resource.conflict"));
    }

    // AC-7: the full lifecycle, and back from ARCHIVED through SUSPENDED (IMP-001)
    @Test
    void changeStatus_fullLifecycle_archivedComesBackSuspendedThenActive() {
        String id = Json.body(create(validBody("École Cycle"))).get("id").asString();
        String[] path = {"ACTIVE", "SUSPENDED", "ACTIVE", "SUSPENDED", "ARCHIVED"};
        int version = path.length;
        for (int i = 0; i < path.length; i++) {
            assertThat(changeStatus(id, path[i], i)).hasStatus(HttpStatus.OK);
        }

        assertThat(Json.body(get(id)).get("allowedTransitions").toString()).isEqualTo("[\"SUSPENDED\"]");
        assertProblem(changeStatus(id, "ACTIVE", version), HttpStatus.CONFLICT, "organization.invalidTransition");
        assertThat(changeStatus(id, "SUSPENDED", version)).hasStatus(HttpStatus.OK);
        assertThat(changeStatus(id, "ACTIVE", version + 1)).hasStatus(HttpStatus.OK);
    }

    @Test
    void get_unknown_404OrganizationNotFound() {
        assertProblem(get(UUID.randomUUID().toString()), HttpStatus.NOT_FOUND, "organization.notFound");
    }

    // ------------------------------------------------------------------------------------ helpers

    static Map<String, Object> validBody(String legalNameFr) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("legalNameFr", legalNameFr);
        body.put("legalNameAr", "مدرسة الزياتين");
        body.put("taxId", " 1234567a/a/m/000 ");
        body.put("phone", PHONE);
        body.put("email", EMAIL);
        body.put("addressFr", "Rue de la Liberté, Tunis");
        body.put("planMaxStudents", 300);
        body.put("planExpiresOn", "2027-09-30");
        return body;
    }

    private MvcTestResult create(Map<String, Object> body) {
        return mvc.post()
                .uri(BASE)
                .header(HttpHeaders.AUTHORIZATION, admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(body))
                .exchange();
    }

    private MvcTestResult patch(String id, Map<String, Object> body) {
        return mvc.patch()
                .uri(BASE + "/" + id)
                .header(HttpHeaders.AUTHORIZATION, admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(body))
                .exchange();
    }

    private MvcTestResult changeStatus(String id, String status, long version) {
        return mvc.post()
                .uri(BASE + "/" + id + "/status")
                .header(HttpHeaders.AUTHORIZATION, admin())
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(Map.of("status", status, "version", version)))
                .exchange();
    }

    private MvcTestResult get(String id) {
        return mvc.get()
                .uri(BASE + "/" + id)
                .header(HttpHeaders.AUTHORIZATION, admin())
                .exchange();
    }

    private String admin() {
        return fixture.bearer(PLATFORM_ADMIN, null);
    }
}
