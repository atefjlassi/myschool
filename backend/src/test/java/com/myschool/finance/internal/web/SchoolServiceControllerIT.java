package com.myschool.finance.internal.web;

import static com.myschool.testsupport.ApiCalls.services;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.finance.SchoolServiceApi;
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

/** F-101 step 6, AC-8, AC-10, AC-12 / design 6.5: school services of an establishment. */
@TenantIsolationTest
@RequiredArgsConstructor
class SchoolServiceControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SchoolServiceApi schoolServiceApi;

    private ApiCalls api;
    private String uri;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
        uri = services(ESTABLISHMENT_A1);
    }

    // Step 6: create (name AR optional), list in creation order
    @Test
    void create_valid_201AndListed() {
        MvcTestResult result = api.post(
                uri, Map.of("type", "CANTEEN", "nameFr", " Cantine ", "nameAr", "المطعم المدرسي"), DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode created = Json.body(result);
        assertThat(created.get("nameFr").asString()).isEqualTo("Cantine");
        assertThat(created.get("type").asString()).isEqualTo("CANTEEN");
        assertThat(created.get("active").asBoolean()).isTrue();
        api.post(uri, Map.of("type", "OTHER", "nameFr", "Robotique"), OWNER_A, ORG_A);

        assertThat(Json.body(api.get(uri, DIRECTOR_A1, ORG_A)).get("content"))
                .extracting(n -> n.get("nameFr").asString())
                .containsExactly("Cantine", "Robotique");
    }

    // Design 6.5: validation and duplicate name (case-insensitive) per establishment
    @Test
    void create_invalidOrDuplicate_400Or409() {
        assertProblem(api.post(uri, Map.of("nameFr", "X"), OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
        assertProblem(
                api.post(uri, Map.of("type", "BAR", "nameFr", "X"), OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.malformed");
        api.post(uri, Map.of("type", "TRANSPORT", "nameFr", "Transport"), OWNER_A, ORG_A);
        assertProblem(
                api.post(uri, Map.of("type", "TRANSPORT", "nameFr", "TRANSPORT"), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "service.duplicateName");
        assertThat(api.post(
                        services(ESTABLISHMENT_A2), Map.of("type", "TRANSPORT", "nameFr", "Transport"), OWNER_A, ORG_A))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC-8 / AC-9: deactivate, clear name AR, rename; stale version; delete
    @Test
    void updateAndDelete_mergePatch() {
        JsonNode created =
                api.postJson(uri, Map.of("type", "STUDY", "nameFr", "Étude", "nameAr", "مراجعة"), OWNER_A, ORG_A);
        String item = uri + "/" + created.get("id").asString();

        Map<String, Object> patch = new HashMap<>();
        patch.put("version", 0);
        patch.put("active", false);
        patch.put("nameAr", null);
        JsonNode updated = Json.body(api.patch(item, patch, OWNER_A, ORG_A));
        assertThat(updated.get("active").asBoolean()).isFalse();
        assertThat(updated.get("nameAr").isNull()).isTrue();
        assertThat(updated.get("nameFr").asString()).isEqualTo("Étude");
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> schoolServiceApi.findActive(ESTABLISHMENT_A1)))
                .isEmpty();
        api.post(uri, Map.of("type", "CANTEEN", "nameFr", "Cantine"), OWNER_A, ORG_A);
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> schoolServiceApi.findActive(ESTABLISHMENT_A1)))
                .extracting(ref -> ref.nameFr())
                .containsExactly("Cantine");
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> schoolServiceApi.findActive(ESTABLISHMENT_A1)))
                .isEmpty();

        assertProblem(
                api.patch(item, Map.of("version", 0, "nameFr", "Y"), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertThat(api.delete(item + "?version=1", OWNER_A, ORG_A)).hasStatus(HttpStatus.NO_CONTENT);
        assertProblem(api.delete(item + "?version=1", OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "service.notFound");
    }

    // Review fix: an explicit null on type, nameFr or active -> 400 validation.required; nothing changed
    @Test
    void update_explicitNullOnRequired_400() {
        JsonNode created = api.postJson(uri, Map.of("type", "CLUB", "nameFr", "Club"), OWNER_A, ORG_A);
        String item = uri + "/" + created.get("id").asString();

        for (String field : java.util.List.of("type", "nameFr", "active")) {
            Map<String, Object> patch = new HashMap<>();
            patch.put("version", 0);
            patch.put(field, null);

            MvcTestResult result = api.patch(item, patch, OWNER_A, ORG_A);

            assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
            assertThat(Json.body(result).get("errors").toString())
                    .as(field)
                    .contains("{\"field\":\"" + field + "\",\"code\":\"validation.required\"}");
        }
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A))
                        .get("content")
                        .get(0)
                        .get("version")
                        .asLong())
                .isZero();
    }

    // AC-10 / AC-12: scope and isolation
    @Test
    void scopeAndIsolation() {
        JsonNode created = api.postJson(uri, Map.of("type", "CLUB", "nameFr", "Club échecs"), OWNER_A, ORG_A);

        assertProblem(api.get(services(ESTABLISHMENT_A2), DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(api.get(uri, TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(api.get(uri, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(
                api.patch(
                        services(ESTABLISHMENT_B1) + "/" + created.get("id").asString(),
                        Map.of("version", 0, "active", false),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "service.notFound");
        assertProblem(
                api.patch(
                        services(ESTABLISHMENT_A2) + "/" + created.get("id").asString(),
                        Map.of("version", 0, "active", false),
                        OWNER_A,
                        ORG_A),
                HttpStatus.NOT_FOUND,
                "service.notFound");
    }
}
