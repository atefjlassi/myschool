package com.myschool.academic.internal.web;

import static com.myschool.testsupport.ApiCalls.classes;
import static com.myschool.testsupport.ApiCalls.level;
import static com.myschool.testsupport.ApiCalls.newClass;
import static com.myschool.testsupport.ApiCalls.offeredLevels;
import static com.myschool.testsupport.ApiCalls.selection;
import static com.myschool.testsupport.ApiCalls.yearBody;
import static com.myschool.testsupport.ApiCalls.years;
import static com.myschool.testsupport.CatalogIds.PRIMARY_1;
import static com.myschool.testsupport.CatalogIds.PRIMARY_2;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-101 AC-7, AC-8, AC-12 / design 6.4: bulk class creation, renaming, deleting. */
@TenantIsolationTest
@RequiredArgsConstructor
class SchoolClassControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;
    private UUID yearId;
    private String uri;
    private String primary1;
    private String primary2;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
        yearId = UUID.fromString(api.postJson(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A)
                .get("id")
                .asString());
        JsonNode levels = Json.body(api.put(
                        offeredLevels(ESTABLISHMENT_A1, yearId),
                        selection(level(PRIMARY_1), level(PRIMARY_2)),
                        OWNER_A,
                        ORG_A))
                .get("content");
        primary1 = levels.get(0).get("id").asString();
        primary2 = levels.get(1).get("id").asString();
        uri = classes(ESTABLISHMENT_A1, yearId);
    }

    // AC-7: batch created atomically, names normalised, request order kept
    @Test
    void create_batch_201() {
        Map<String, Object> withCapacity = newClass(primary1, "  1B   2 ");
        withCapacity.put("capacity", 28);

        MvcTestResult result = api.post(
                uri, batch(newClass(primary1, "1B1"), withCapacity, newClass(primary2, "2B1")), DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode content = Json.body(result).get("content");
        assertThat(content).extracting(n -> n.get("name").asString()).containsExactly("1B1", "1B 2", "2B1");
        assertThat(content.get(1).get("capacity").asInt()).isEqualTo(28);
        assertThat(content.get(0).get("capacity").isNull()).isTrue();
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A)).get("content")).hasSize(3);
    }

    // AC-7: duplicates in the batch and vs existing (inactive, case and space variants) -> 409, nothing created
    @Test
    void create_duplicates_409WithIndexedErrorsNothingCreated() {
        JsonNode existing = Json.body(api.post(uri, batch(newClass(primary1, "1B1")), OWNER_A, ORG_A))
                .get("content")
                .get(0);
        api.patch(uri + "/" + existing.get("id").asString(), Map.of("version", 0, "active", false), OWNER_A, ORG_A);

        MvcTestResult result = api.post(
                uri,
                batch(newClass(primary1, "1b1"), newClass(primary2, "2B 1"), newClass(primary2, " 2b  1 ")),
                OWNER_A,
                ORG_A);

        assertProblem(result, HttpStatus.CONFLICT, "class.duplicateName");
        assertThat(Json.body(result).get("errors").toString())
                .contains("{\"field\":\"classes[0].name\",\"code\":\"class.duplicateName\"}")
                .contains("{\"field\":\"classes[2].name\",\"code\":\"class.duplicateName\"}")
                .doesNotContain("classes[1]");
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A)).get("content")).hasSize(1);
    }

    // AC-7: renaming to a duplicate -> 409 on field name; renaming otherwise works
    @Test
    void update_renameToDuplicate_409() {
        JsonNode created = Json.body(
                        api.post(uri, batch(newClass(primary1, "1B1"), newClass(primary1, "1B2")), OWNER_A, ORG_A))
                .get("content");
        String second = uri + "/" + created.get(1).get("id").asString();

        MvcTestResult duplicate = api.patch(second, Map.of("version", 0, "name", "1b1"), OWNER_A, ORG_A);
        assertProblem(duplicate, HttpStatus.CONFLICT, "class.duplicateName");
        assertThat(Json.body(duplicate).get("errors").toString()).contains("\"field\":\"name\"");

        Map<String, Object> patch = new HashMap<>();
        patch.put("version", 0);
        patch.put("name", "1B-Bleu");
        patch.put("capacity", 30);
        JsonNode renamed = Json.body(api.patch(second, patch, OWNER_A, ORG_A));
        assertThat(renamed.get("name").asString()).isEqualTo("1B-Bleu");
        assertThat(renamed.get("capacity").asInt()).isEqualTo(30);

        Map<String, Object> clear = new HashMap<>();
        clear.put("version", 1);
        clear.put("capacity", null);
        assertThat(Json.body(api.patch(second, clear, OWNER_A, ORG_A))
                        .get("capacity")
                        .isNull())
                .isTrue();
    }

    // Review fix: a class cannot be reactivated under an inactive offered level; explicit nulls -> required
    @Test
    void update_reactivateUnderInactiveLevel_400() {
        String id = Json.body(api.post(uri, batch(newClass(primary1, "1B1")), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();
        // deactivating the level cascades to the class (version 1)
        api.patch(
                offeredLevels(ESTABLISHMENT_A1, yearId) + "/" + primary1,
                Map.of("version", 0, "active", false),
                OWNER_A,
                ORG_A);

        MvcTestResult result = api.patch(uri + "/" + id, Map.of("version", 1, "active", true), OWNER_A, ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains("{\"field\":\"active\",\"code\":\"class.offeredLevelInvalid\"}");

        api.patch(
                offeredLevels(ESTABLISHMENT_A1, yearId) + "/" + primary1,
                Map.of("version", 1, "active", true),
                OWNER_A,
                ORG_A);
        assertThat(Json.body(api.patch(uri + "/" + id, Map.of("version", 1, "active", true), OWNER_A, ORG_A))
                        .get("active")
                        .asBoolean())
                .isTrue();

        for (String field : List.of("name", "active")) {
            Map<String, Object> patch = new HashMap<>();
            patch.put("version", 2);
            patch.put(field, null);
            assertThat(Json.body(api.patch(uri + "/" + id, patch, OWNER_A, ORG_A))
                            .get("errors")
                            .toString())
                    .as(field)
                    .contains("{\"field\":\"" + field + "\",\"code\":\"validation.required\"}");
        }
    }

    // AC-7: the unique index is the race backstop: concurrent identical batches -> one 201, one 409
    @Test
    void create_concurrentBatches_oneConflict() throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        List<CompletableFuture<Integer>> calls = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            calls.add(CompletableFuture.supplyAsync(() -> {
                try {
                    start.await();
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return api.post(uri, batch(newClass(primary1, "Race")), OWNER_A, ORG_A)
                        .getResponse()
                        .getStatus();
            }));
        }
        start.countDown();

        List<Integer> statuses = new ArrayList<>();
        for (CompletableFuture<Integer> call : calls) {
            statuses.add(call.get());
        }
        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(Json.body(api.get(uri, OWNER_A, ORG_A)).get("content")).hasSize(1);
    }

    // Design 6.4: inactive or foreign offered level, bad name -> 400 field errors
    @Test
    void create_invalidItems_400() {
        api.patch(
                offeredLevels(ESTABLISHMENT_A1, yearId) + "/" + primary2,
                Map.of("version", 0, "active", false),
                OWNER_A,
                ORG_A);

        MvcTestResult result = api.post(
                uri,
                batch(
                        newClass(primary2, "2B1"),
                        newClass(UUID.randomUUID().toString(), "X1"),
                        newClass(primary1, "1B<1>")),
                OWNER_A,
                ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains("{\"field\":\"classes[0].offeredLevelId\",\"code\":\"class.offeredLevelInvalid\"}")
                .contains("{\"field\":\"classes[1].offeredLevelId\",\"code\":\"class.offeredLevelInvalid\"}")
                .contains("{\"field\":\"classes[2].name\",\"code\":\"validation.format\"}");
        assertProblem(
                api.post(uri, Map.of("classes", List.of()), OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    // Design 6.4: at most 300 classes per year
    @Test
    void create_301stClass_409LimitExceeded() {
        api.post(
                uri,
                batch(IntStream.rangeClosed(1, 200)
                        .mapToObj(n -> newClass(primary1, "A" + n))
                        .toArray()),
                OWNER_A,
                ORG_A);
        assertThat(api.post(
                        uri,
                        batch(IntStream.rangeClosed(1, 100)
                                .mapToObj(n -> newClass(primary2, "B" + n))
                                .toArray()),
                        OWNER_A,
                        ORG_A))
                .hasStatus(HttpStatus.CREATED);

        assertProblem(
                api.post(uri, batch(newClass(primary2, "C1")), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "collection.limitExceeded");
    }

    // AC-7 / AC-8: delete an unreferenced class; wrong version -> 409
    @Test
    void delete_class_204() {
        String id = Json.body(api.post(uri, batch(newClass(primary1, "1B1")), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();

        assertProblem(
                api.delete(uri + "/" + id + "?version=3", OWNER_A, ORG_A), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(api.delete(uri + "/" + id + "?version=0", DIRECTOR_A1, ORG_A))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertProblem(
                api.delete(uri + "/" + id + "?version=0", OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "class.notFound");
    }

    // AC-10 / AC-12: DIRECTOR of A1 cannot reach A2's year path; tenant B gets 404
    @Test
    void scopeAndIsolation_forbiddenOr404() {
        assertProblem(
                api.get(classes(ESTABLISHMENT_A2, yearId), DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                api.get(classes(ESTABLISHMENT_A2, yearId), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "academicYear.notFound");
        assertProblem(api.get(uri, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
    }

    private static Map<String, Object> batch(Object... items) {
        return Map.of("classes", List.of(items));
    }
}
