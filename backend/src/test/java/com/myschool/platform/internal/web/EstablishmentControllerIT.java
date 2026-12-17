package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ApiCalls.ESTABLISHMENTS;
import static com.myschool.testsupport.ApiCalls.establishment;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-101 AC-2, AC-10, AC-12 / design 6.6, 9: establishments CRUD, scope, isolation and audit. */
@TenantIsolationTest
@RequiredArgsConstructor
class EstablishmentControllerIT {

    private static final String DIRECTOR_NAME = "Mounira Ben Ali";
    private static final String PHONE = "+21671222333";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;

    @BeforeEach
    void setUp() {
        fixture.reset();
        api = new ApiCalls(mvc, fixture);
    }

    // AC-2: name FR + cycles; name AR optional; cycles sorted/distinct; Location; audited without PII
    @Test
    void create_valid_201AndAudited() {
        Map<String, Object> body = body("  École Les Pins ");
        body.put("cycles", List.of("SECONDARY", "PRIMARY", "PRIMARY"));
        body.put("directorNameFr", DIRECTOR_NAME);
        body.put("phone", PHONE);

        MvcTestResult result = api.post(ESTABLISHMENTS, body, OWNER_A, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode created = Json.body(result);
        UUID id = UUID.fromString(created.get("id").asString());
        assertThat(result.getResponse().getHeader(HttpHeaders.LOCATION)).isEqualTo(establishment(id));
        assertThat(created.get("nameFr").asString()).isEqualTo("École Les Pins");
        assertThat(created.get("nameAr").isNull()).isTrue();
        assertThat(created.get("cycles").toString()).isEqualTo("[\"PRIMARY\",\"SECONDARY\"]");
        assertThat(created.get("version").asLong()).isZero();
        assertThat(fixture.auditRows("establishment.created"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "ok")
                        .containsEntry("tenant_id", ORG_A)
                        .containsEntry("target_type", "ESTABLISHMENT")
                        .containsEntry("target_id", id)
                        .containsEntry("platform_scope", false));
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(DIRECTOR_NAME, PHONE, "Pins"));
    }

    // AC-2: name FR and at least one cycle are required; an unknown cycle is rejected
    @Test
    void create_missingNameOrCycles_400() {
        MvcTestResult noCycles = api.post(ESTABLISHMENTS, Map.of("nameFr", "X", "cycles", List.of()), OWNER_A, ORG_A);
        assertProblem(noCycles, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(noCycles).get("errors").toString()).contains("\"field\":\"cycles\"");

        MvcTestResult noName = api.post(ESTABLISHMENTS, Map.of("cycles", List.of("PRIMARY")), OWNER_A, ORG_A);
        assertProblem(noName, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(noName).get("errors").toString()).contains("\"field\":\"nameFr\"");

        MvcTestResult blankName = api.post(ESTABLISHMENTS, body("   "), OWNER_A, ORG_A);
        assertProblem(blankName, HttpStatus.BAD_REQUEST, "request.invalid");

        assertThat(api.post(ESTABLISHMENTS, Map.of("nameFr", "X", "cycles", List.of("UNIVERSITY")), OWNER_A, ORG_A))
                .hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(fixture.auditRows("establishment.created"))
                .allSatisfy(row -> assertThat(row.get("outcome")).isNotEqualTo("ok"));
    }

    // Design 6.6: duplicate name FR (case-insensitive) -> 409; other tenant may reuse it
    @Test
    void create_duplicateName_409() {
        api.post(ESTABLISHMENTS, body("École A"), OWNER_A, ORG_A);

        assertProblem(
                api.post(ESTABLISHMENTS, body("école a"), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "establishment.duplicateName");
        assertThat(api.post(ESTABLISHMENTS, body("École A"), OWNER_B, ORG_B)).hasStatus(HttpStatus.CREATED);
        assertThat(fixture.auditRows("establishment.created"))
                .extracting(row -> row.get("outcome"))
                .containsExactly("ok", "error", "ok");
    }

    // AC-9: merge PATCH (absent unchanged, null clears); stale version -> 409; audited
    @Test
    void update_mergePatch_absentUnchangedNullClears() {
        Map<String, Object> body = body("École P");
        body.put("nameAr", "مدرسة");
        body.put("addressFr", "Tunis");
        JsonNode created = api.postJson(ESTABLISHMENTS, body, OWNER_A, ORG_A);
        String uri = establishment(UUID.fromString(created.get("id").asString()));

        Map<String, Object> patch = new HashMap<>();
        patch.put("version", 0);
        patch.put("nameAr", null);
        patch.put("cycles", List.of("PRESCHOOL"));
        MvcTestResult result = api.patch(uri, patch, OWNER_A, ORG_A);

        assertThat(result).hasStatusOk();
        JsonNode updated = Json.body(result);
        assertThat(updated.get("nameFr").asString()).isEqualTo("École P");
        assertThat(updated.get("nameAr").isNull()).isTrue();
        assertThat(updated.get("addressFr").asString()).isEqualTo("Tunis");
        assertThat(updated.get("cycles").toString()).isEqualTo("[\"PRESCHOOL\"]");
        assertThat(updated.get("version").asLong()).isEqualTo(1);
        assertProblem(
                api.patch(uri, Map.of("version", 0, "nameFr", "Z"), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertProblem(
                api.patch(uri, Map.of("version", 1, "cycles", List.of()), OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        assertThat(fixture.auditRows("establishment.updated"))
                .extracting(row -> row.get("outcome"))
                .containsExactly("ok", "error", "error");
    }

    // Design 3.6: delete referenced by a year, a service or a membership -> 409 establishment.inUse
    @Test
    void delete_referenced_409InUse() {
        fixture.withEstablishments(); // DIRECTOR_A1 membership references A1
        assertProblem(
                api.delete(establishment(ESTABLISHMENT_A1) + "?version=0", OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "establishment.inUse");

        fixture.insertStructure(ORG_A, ESTABLISHMENT_A2); // year + service
        assertProblem(
                api.delete(establishment(ESTABLISHMENT_A2) + "?version=0", OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "establishment.inUse");
        assertThat(fixture.auditRows("establishment.deleted"))
                .extracting(row -> row.get("error_code"))
                .containsExactly("establishment.inUse", "establishment.inUse");
    }

    // Design 3.6: delete clean -> 204, setup progress rows go with it; stale version -> 409
    @Test
    void delete_clean_204AndProgressGone() {
        JsonNode created = api.postJson(ESTABLISHMENTS, body("École D"), OWNER_A, ORG_A);
        UUID id = UUID.fromString(created.get("id").asString());
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO setup_progress (tenant_id, establishment_id, step, completed_at)"
                        + " VALUES (?, ?, 'SERVICES', now())")
                .params(ORG_A, id)
                .update());

        assertProblem(
                api.delete(establishment(id) + "?version=7", OWNER_A, ORG_A), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(api.delete(establishment(id) + "?version=0", OWNER_A, ORG_A)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM establishment WHERE id = ?")
                        .param(id)
                        .query(Long.class)
                        .single()))
                .isZero();
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM setup_progress WHERE establishment_id = ?")
                        .param(id)
                        .query(Long.class)
                        .single()))
                .isZero();
        assertThat(fixture.auditRows("establishment.deleted"))
                .extracting(row -> row.get("outcome"))
                .containsExactly("error", "ok");
    }

    // AC-10: list filtered by scope; DIRECTOR reads own, not the other; owner-only writes
    @Test
    void scope_director_ownEstablishmentOnlyAndReadOnly() {
        fixture.withEstablishments();

        JsonNode ownerList = Json.body(api.get(ESTABLISHMENTS, OWNER_A, ORG_A));
        assertThat(ownerList.get("content"))
                .extracting(n -> n.get("id").asString())
                .containsExactly(ESTABLISHMENT_A1.toString(), ESTABLISHMENT_A2.toString());
        assertThat(ownerList.get("page").get("totalElements").asLong()).isEqualTo(2);

        JsonNode directorList = Json.body(api.get(ESTABLISHMENTS, DIRECTOR_A1, ORG_A));
        assertThat(directorList.get("content"))
                .extracting(n -> n.get("id").asString())
                .containsExactly(ESTABLISHMENT_A1.toString());

        assertThat(api.get(establishment(ESTABLISHMENT_A1), DIRECTOR_A1, ORG_A)).hasStatusOk();
        assertProblem(
                api.get(establishment(ESTABLISHMENT_A2), DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                api.post(ESTABLISHMENTS, body("École X"), DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                api.patch(establishment(ESTABLISHMENT_A1), Map.of("version", 0, "nameFr", "Y"), DIRECTOR_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertProblem(
                api.delete(establishment(ESTABLISHMENT_A1) + "?version=0", DIRECTOR_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertProblem(api.get(ESTABLISHMENTS, SECRETARY_B, ORG_B), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // AC-12: another tenant's establishment is 404 (owner has organization-wide scope but RLS/tenant filter)
    @Test
    void isolation_otherTenantsEstablishment_404AndNotListed() {
        fixture.withEstablishments();

        assertProblem(
                api.get(establishment(ESTABLISHMENT_B1), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertProblem(
                api.patch(establishment(ESTABLISHMENT_B1), Map.of("version", 0, "nameFr", "Pirate"), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertProblem(
                api.delete(establishment(ESTABLISHMENT_B1) + "?version=0", OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertThat(Json.body(api.get(ESTABLISHMENTS, OWNER_B, ORG_B)).get("content"))
                .extracting(n -> n.get("id").asString())
                .containsExactly(ESTABLISHMENT_B1.toString());
    }

    // Design 7: sort whitelist
    @Test
    void list_invalidSort_400() {
        assertProblem(
                api.get(ESTABLISHMENTS + "?sort=phone,asc", OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    private static Map<String, Object> body(String nameFr) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("nameFr", nameFr);
        body.put("cycles", List.of("PRIMARY"));
        return body;
    }
}
