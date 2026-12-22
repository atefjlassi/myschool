package com.myschool.academic.internal.web;

import static com.myschool.testsupport.ApiCalls.classes;
import static com.myschool.testsupport.ApiCalls.level;
import static com.myschool.testsupport.ApiCalls.newClass;
import static com.myschool.testsupport.ApiCalls.offeredLevels;
import static com.myschool.testsupport.ApiCalls.selection;
import static com.myschool.testsupport.ApiCalls.yearBody;
import static com.myschool.testsupport.ApiCalls.years;
import static com.myschool.testsupport.CatalogIds.EXPERIMENTAL_SCIENCES;
import static com.myschool.testsupport.CatalogIds.LETTERS;
import static com.myschool.testsupport.CatalogIds.MATHEMATICS;
import static com.myschool.testsupport.CatalogIds.PREPARATORY_7;
import static com.myschool.testsupport.CatalogIds.PRIMARY_1;
import static com.myschool.testsupport.CatalogIds.PRIMARY_2;
import static com.myschool.testsupport.CatalogIds.RETIRED_OR_UNKNOWN;
import static com.myschool.testsupport.CatalogIds.SECONDARY_2;
import static com.myschool.testsupport.CatalogIds.SECONDARY_3;
import static com.myschool.testsupport.CatalogIds.SECONDARY_4;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-101 AC-5, AC-6, AC-8, AC-12 / design 6.3: offered levels copied from the catalog. */
@TenantIsolationTest
@RequiredArgsConstructor
class OfferedLevelControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;
    private UUID yearId;
    private String uri;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
        yearId = UUID.fromString(api.postJson(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A)
                .get("id")
                .asString());
        uri = offeredLevels(ESTABLISHMENT_A1, yearId);
    }

    // AC-5: copies with templateRef, catalog version, composed FR/AR labels and short code, catalog order
    @Test
    void set_selection_createsCatalogCopies() {
        MvcTestResult result =
                api.put(uri, selection(level(SECONDARY_4, MATHEMATICS, LETTERS), level(PRIMARY_1)), DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatusOk();
        JsonNode content = Json.body(result).get("content");
        assertThat(content).hasSize(3);
        assertThat(content.get(0).get("catalogLevelId").asString()).isEqualTo(PRIMARY_1);
        assertThat(content.get(0).get("catalogSectionId").isNull()).isTrue();
        assertThat(content.get(0).get("shortCode").asString()).isEqualTo("1B");
        assertThat(content.get(0).get("labelAr").asString()).isEqualTo("السنة الأولى أساسي");
        assertThat(content.get(0).get("catalogVersion").asInt()).isEqualTo(2);
        JsonNode letters = content.get(1);
        assertThat(letters.get("catalogSectionId").asString()).isEqualTo(LETTERS);
        assertThat(letters.get("shortCode").asString()).isEqualTo("4L");
        assertThat(letters.get("sortOrder").asInt()).isEqualTo(1601);
        JsonNode maths = content.get(2);
        assertThat(maths.get("labelFr").asString()).isEqualTo("4ème année secondaire — Mathématiques");
        assertThat(maths.get("labelAr").asString()).isEqualTo("السنة الرابعة ثانوي — رياضيات");
        assertThat(maths.get("shortCode").asString()).isEqualTo("4M");
        assertThat(maths.get("active").asBoolean()).isTrue();
    }

    // AC-5: re-PUT is idempotent (same ids); unselected unreferenced pairs are deleted
    @Test
    void set_again_idempotentAndRemovesUnselected() {
        JsonNode first = Json.body(api.put(uri, selection(level(PRIMARY_1), level(PRIMARY_2)), OWNER_A, ORG_A))
                .get("content");
        JsonNode second = Json.body(api.put(uri, selection(level(PRIMARY_1), level(PRIMARY_2)), OWNER_A, ORG_A))
                .get("content");
        assertThat(second.toString()).isEqualTo(first.toString());

        JsonNode third = Json.body(api.put(uri, selection(level(PRIMARY_2)), OWNER_A, ORG_A))
                .get("content");
        assertThat(third).extracting(n -> n.get("catalogLevelId").asString()).containsExactly(PRIMARY_2);
    }

    // AC-6: a REQUIRED level without section; a section not offered at that level; a section on a NONE level
    @Test
    void set_sectionRules_400FieldErrors() {
        MvcTestResult result = api.put(
                uri,
                selection(
                        level(SECONDARY_3),
                        level(SECONDARY_2, MATHEMATICS),
                        level(PRIMARY_1, LETTERS),
                        level(RETIRED_OR_UNKNOWN)),
                OWNER_A,
                ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains("{\"field\":\"levels[0]\",\"code\":\"offeredLevel.sectionRequired\"}")
                .contains("{\"field\":\"levels[1]\",\"code\":\"offeredLevel.sectionNotAllowed\"}")
                .contains("{\"field\":\"levels[2]\",\"code\":\"offeredLevel.sectionNotAllowed\"}")
                .contains("{\"field\":\"levels[3]\",\"code\":\"catalog.unknownLevel\"}");
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A)).get("content")).isEmpty();
    }

    // AC-8: removing a level with classes -> 409 offeredLevel.inUse with the item, nothing changed
    @Test
    void set_removeLevelWithClasses_409InUse() {
        JsonNode levels = Json.body(api.put(uri, selection(level(PRIMARY_1), level(PRIMARY_2)), OWNER_A, ORG_A))
                .get("content");
        String primary1 = levels.get(0).get("id").asString();
        api.post(
                classes(ESTABLISHMENT_A1, yearId),
                Map.of("classes", List.of(newClass(primary1, "1B1"))),
                OWNER_A,
                ORG_A);

        MvcTestResult result = api.put(uri, selection(), OWNER_A, ORG_A);

        assertProblem(result, HttpStatus.CONFLICT, "offeredLevel.inUse");
        assertThat(Json.body(result).get("errors").toString())
                .contains("{\"field\":\"offeredLevels[" + primary1 + "]\",\"code\":\"offeredLevel.inUse\"}");
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A)).get("content")).hasSize(2);
        assertProblem(
                api.delete(uri + "/" + primary1 + "?version=0", OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "offeredLevel.inUse");
    }

    // AC-8: deactivating cascades to classes, reactivating does not; re-selecting an inactive pair reactivates
    @Test
    void update_deactivate_cascadesToClasses() {
        String levelId = Json.body(api.put(uri, selection(level(SECONDARY_3, EXPERIMENTAL_SCIENCES)), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();
        api.post(
                classes(ESTABLISHMENT_A1, yearId),
                Map.of("classes", List.of(newClass(levelId, "3SE1"), newClass(levelId, "3SE2"))),
                OWNER_A,
                ORG_A);

        MvcTestResult result = api.patch(
                uri + "/" + levelId, Map.of("version", 0, "active", false, "shortCode", " 3Sc "), OWNER_A, ORG_A);

        assertThat(result).hasStatusOk();
        assertThat(Json.body(result).get("shortCode").asString()).isEqualTo("3Sc");
        assertThat(Json.body(api.get(classes(ESTABLISHMENT_A1, yearId), OWNER_A, ORG_A))
                        .get("content"))
                .extracting(n -> n.get("active").asBoolean())
                .containsExactly(false, false);

        assertProblem(
                api.patch(uri + "/" + levelId, Map.of("version", 0, "active", true), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        JsonNode reactivated =
                Json.body(api.patch(uri + "/" + levelId, Map.of("version", 1, "active", true), OWNER_A, ORG_A));
        assertThat(reactivated.get("active").asBoolean()).isTrue();
        assertThat(Json.body(api.get(classes(ESTABLISHMENT_A1, yearId), OWNER_A, ORG_A))
                        .get("content"))
                .extracting(n -> n.get("active").asBoolean())
                .containsExactly(false, false);
    }

    // Review fix (design 6.3): re-PUT with an inactive pair keeps it inactive; untouched pairs keep their version
    @Test
    void set_again_inactivePairStaysInactiveVersionsUnchanged() {
        JsonNode levels = Json.body(api.put(uri, selection(level(PRIMARY_1), level(PRIMARY_2)), OWNER_A, ORG_A))
                .get("content");
        String primary1 = levels.get(0).get("id").asString();
        api.patch(uri + "/" + primary1, Map.of("version", 0, "active", false), OWNER_A, ORG_A);

        JsonNode after = Json.body(api.put(
                        uri, selection(level(PRIMARY_1), level(PRIMARY_2), level(PREPARATORY_7)), OWNER_A, ORG_A))
                .get("content");

        assertThat(after).hasSize(3);
        assertThat(after.get(0).get("id").asString()).isEqualTo(primary1);
        assertThat(after.get(0).get("active").asBoolean()).isFalse();
        assertThat(after.get(0).get("version").asLong()).isEqualTo(1);
        assertThat(after.get(1).get("active").asBoolean()).isTrue();
        assertThat(after.get(1).get("version").asLong()).isZero();
    }

    // Review fix: a concurrent save inserting the same pair -> 409 resource.conflict (unique index backstop)
    @Test
    void set_concurrentInsertOfSamePair_409Conflict() throws Exception {
        CompletableFuture<MvcTestResult> put = fixture.asOwner(() -> {
            fixture.owner()
                    .sql("INSERT INTO offered_level (tenant_id, establishment_id, academic_year_id, catalog_level_id,"
                            + " catalog_version, label_fr, label_ar, short_code, sort_order)"
                            + " VALUES (?, ?, ?, ?::uuid, 1, 'x', 'x', '1B', 400)")
                    .params(ORG_A, ESTABLISHMENT_A1, yearId, PRIMARY_1)
                    .update();
            // the PUT reads no pair, then blocks on the unique index until this transaction commits
            CompletableFuture<MvcTestResult> call =
                    CompletableFuture.supplyAsync(() -> api.put(uri, selection(level(PRIMARY_1)), OWNER_A, ORG_A));
            sleep(1500);
            return call;
        });

        assertProblem(put.get(30, TimeUnit.SECONDS), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A)).get("content")).hasSize(1);
    }

    // Review fix: an explicit null on a required property -> 400 validation.required
    @Test
    void update_explicitNull_400Required() {
        String levelId = Json.body(api.put(uri, selection(level(PRIMARY_1)), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();
        for (String field : List.of("labelFr", "labelAr", "shortCode", "active")) {
            Map<String, Object> patch = new HashMap<>();
            patch.put("version", 0);
            patch.put(field, null);

            MvcTestResult result = api.patch(uri + "/" + levelId, patch, OWNER_A, ORG_A);

            assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
            assertThat(Json.body(result).get("errors").toString())
                    .as(field)
                    .contains("{\"field\":\"" + field + "\",\"code\":\"validation.required\"}");
        }
    }

    static void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // AC-8: an unreferenced offered level can be deleted
    @Test
    void delete_unreferenced_204() {
        String levelId = Json.body(api.put(uri, selection(level(PRIMARY_1)), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();

        assertThat(api.delete(uri + "/" + levelId + "?version=0", DIRECTOR_A1, ORG_A))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A)).get("content")).isEmpty();
    }

    // AC-12: tenant B cannot read or write A's offered levels
    @Test
    void isolation_ownerB_404() {
        String levelId = Json.body(api.put(uri, selection(level(PRIMARY_1)), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();

        assertProblem(api.get(uri, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(
                api.patch(
                        offeredLevels(ESTABLISHMENT_B1, yearId) + "/" + levelId,
                        Map.of("version", 0, "active", false),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "academicYear.notFound");
    }
}
