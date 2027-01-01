package com.myschool.academic.internal.web;

import static com.myschool.academic.internal.web.SubjectIT.names;
import static com.myschool.academic.internal.web.SubjectIT.subjects;
import static com.myschool.testsupport.ApiCalls.level;
import static com.myschool.testsupport.ApiCalls.offeredLevels;
import static com.myschool.testsupport.ApiCalls.selection;
import static com.myschool.testsupport.ApiCalls.year;
import static com.myschool.testsupport.CatalogIds.EXPERIMENTAL_SCIENCES;
import static com.myschool.testsupport.CatalogIds.MATHEMATICS;
import static com.myschool.testsupport.CatalogIds.PREPARATORY_7;
import static com.myschool.testsupport.CatalogIds.PRESCHOOL_PS;
import static com.myschool.testsupport.CatalogIds.PRIMARY_1;
import static com.myschool.testsupport.CatalogIds.SECONDARY_4;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TeachingSchool.texts;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-201 AC-1 to AC-4, AC-7 to AC-10, AC-12 and AC-21 to AC-24: subjects and coefficients of the levels. */
@TenantIsolationTest
@RequiredArgsConstructor
class LevelSubjectIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;
    private EnrollmentTestData structure;
    private UUID yearId;
    private String level7;
    private String level4Maths;
    private String level4Sciences;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
        structure = new EnrollmentTestData(fixture);
        yearId = structure.runningYear(ORG_A, ESTABLISHMENT_A1);
        JsonNode levels = Json.body(api.put(
                        offeredLevels(ESTABLISHMENT_A1, yearId),
                        selection(
                                level(PRESCHOOL_PS),
                                level(PREPARATORY_7),
                                level(SECONDARY_4, MATHEMATICS, EXPERIMENTAL_SCIENCES)),
                        OWNER_A,
                        ORG_A))
                .get("content");
        assertThat(texts(levels, "shortCode")).containsExactly("PS", "7B", "4M", "4SE");
        level7 = levels.get(1).get("id").asString();
        level4Maths = levels.get(2).get("id").asString();
        level4Sciences = levels.get(3).get("id").asString();
    }

    // AC-1: no preschool, catalog order, nothing filled in silently
    @Test
    void overview_newLevels_emptyWithoutPreschool() {
        JsonNode body = Json.body(api.get(overviewUri(), DIRECTOR_A1, ORG_A));

        assertThat(body.get("open").asBoolean()).isTrue();
        assertThat(states(body)).containsExactly("7B EMPTY 0 0 0", "4M EMPTY 0 0 0", "4SE EMPTY 0 0 0");
        assertThat(texts(body.get("levels"), "cycle")).containsExactly("PREPARATORY", "SECONDARY", "SECONDARY");
    }

    // AC-2, AC-9: the preview saves nothing; coefficients only for a checked level
    @Test
    void preview_emptyLevels_nothingSaved() {
        JsonNode usual = Json.body(api.get(usualUri(), DIRECTOR_A1, ORG_A)).get("content");

        assertThat(usual).hasSize(3);
        assertThat(usual.get(0).get("checked").asBoolean()).isTrue();
        assertThat(usual.get(0).get("coefficientTotal").asString()).isEqualTo("24.5");
        assertThat(usual.get(0).get("subjects")).hasSize(16);
        assertThat(usual.get(0).get("subjects").get(2).toString())
                .contains("\"Anglais\"")
                .contains("\"الإنجليزية\"")
                .contains("\"coefficient\":\"1.5\"");
        assertThat(usual.get(2).get("checked").asBoolean()).isFalse();
        assertThat(usual.get(2).get("coefficientTotal").isNull()).isTrue();
        assertThat(texts(usual.get(2).get("subjects"), "coefficient")).containsOnlyNulls();
        assertThat(structure.count("SELECT count(*) FROM subject")).isZero();
        assertThat(structure.count("SELECT count(*) FROM level_subject")).isZero();
    }

    // AC-2, AC-8: several levels at once share the subjects of the school; one audit event per level
    @Test
    void fill_severalLevels_copiedAndToComplete() {
        MvcTestResult result = fill(DIRECTOR_A1, level7, level4Sciences);

        assertThat(result).hasStatusOk();
        assertThat(states(Json.body(result)))
                .containsExactly("7B COMPLETE 16 0 24.5", "4M EMPTY 0 0 0", "4SE INCOMPLETE 9 9 0");
        // 16 of the collège, plus philosophy: the rest is shared
        assertThat(texts(schoolSubjects(), "nameFr"))
                .hasSize(17)
                .contains("Philosophie")
                .doesNotHaveDuplicates();
        assertThat(fixture.auditRows("levelSubjects.filled")).hasSize(2);
        // the preview now offers only what is still empty
        assertThat(Json.body(api.get(usualUri(), OWNER_A, ORG_A)).get("content"))
                .singleElement()
                .satisfies(
                        usual -> assertThat(usual.get("level").get("shortCode").asString())
                                .isEqualTo("4M"));
    }

    // AC-2: a level that has subjects is never changed, and nothing else is either
    @Test
    void fill_oneLevelHasSubjects_409NothingSaved() {
        fill(OWNER_A, level7);

        MvcTestResult result = fill(OWNER_A, level4Maths, level7);

        assertProblem(result, HttpStatus.CONFLICT, "level.hasSubjects");
        assertThat(texts(Json.body(result).get("errors"), "field")).containsExactly("offeredLevelIds[1]");
        assertThat(states(Json.body(api.get(overviewUri(), OWNER_A, ORG_A))))
                .containsExactly("7B COMPLETE 16 0 24.5", "4M EMPTY 0 0 0", "4SE EMPTY 0 0 0");
    }

    // AC-2, AC-5: somebody else creates the same subject while several levels are filled
    @Test
    void fill_sameSubjectCreatedMeanwhile_409NothingSaved() throws Exception {
        CompletableFuture<MvcTestResult> filled = fixture.asOwner(() -> {
            fixture.owner()
                    .sql("INSERT INTO subject (tenant_id, establishment_id, name_fr, name_ar, name_fr_key, name_ar_key)"
                            + " VALUES (?, ?, 'Arabe', 'العربية', 'arabe', 'العربيه')")
                    .params(ORG_A, ESTABLISHMENT_A1)
                    .update();
            CompletableFuture<MvcTestResult> call =
                    CompletableFuture.supplyAsync(() -> fill(OWNER_A, level7, level4Maths));
            awaitWaitingLock(call);
            return call;
        });

        assertProblem(filled.get(30, TimeUnit.SECONDS), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(texts(schoolSubjects(), "nameFr")).containsExactly("Arabe");
        assertThat(structure.count("SELECT count(*) FROM level_subject")).isZero();
    }

    // ADR-0031: a subject the school already typed is used again, whatever the accents
    @Test
    void fill_schoolHasTheName_usedAgain() {
        String mine = api.postJson(subjects(ESTABLISHMENT_A1), names("MATHEMATIQUES", "حساب"), OWNER_A, ORG_A)
                .get("id")
                .asString();

        fill(OWNER_A, level4Maths);

        assertThat(texts(get(level4Maths).get("subjects"), "subjectId")).contains(mine);
        assertThat(texts(schoolSubjects(), "nameFr")).contains("MATHEMATIQUES").doesNotContain("Mathématiques");
    }

    // AC-4, AC-7, AC-8, AC-22: add, change, remove and reorder in one save, each one audited
    @Test
    void save_wholeList_addedChangedRemovedReordered() {
        structure.schoolClass(ORG_A, ESTABLISHMENT_A1, yearId, UUID.fromString(level4Maths), "4M1", 30);
        fill(OWNER_A, level4Maths);
        JsonNode before = get(level4Maths);
        assertThat(before.get("coefficientTotal").asString()).isEqualTo("15");
        assertThat(before.get("classNames").toString()).isEqualTo("[\"4M1\"]");
        String chess = api.postJson(subjects(ESTABLISHMENT_A1), names("Échecs", "الشطرنج"), OWNER_A, ORG_A)
                .get("id")
                .asString();
        List<Map<String, Object>> items = items(before);
        String arabic = (String) items.get(0).get("subjectId");
        String english = (String) items.get(2).get("subjectId");
        items.get(0).put("coefficient", "2.5");
        items.remove(2);
        items.add(1, items.remove(items.size() - 1)); // physical education goes second
        items.add(item(chess, false, null));

        MvcTestResult result = save(DIRECTOR_A1, level4Maths, before, items);

        assertThat(result).hasStatusOk();
        JsonNode after = Json.body(result);
        assertThat(after.get("version").asLong())
                .isGreaterThan(before.get("version").asLong());
        assertThat(after.get("state").asString()).isEqualTo("COMPLETE");
        assertThat(after.get("coefficientTotal").asString()).isEqualTo("15.5");
        assertThat(texts(after.get("subjects"), "subjectId"))
                .containsExactlyElementsOf(
                        items.stream().map(i -> (String) i.get("subjectId")).toList())
                .doesNotContain(english);
        assertThat(after.get("subjects").get(0).get("coefficient").asString()).isEqualTo("2.5");
        assertThat(get(level4Maths)).isEqualTo(after);
        // nobody used it: the row is gone, not hidden
        assertThat(structure.count("SELECT count(*) FROM level_subject WHERE NOT active"))
                .isZero();
        assertThat(audited("levelSubject.changed")).containsExactly(arabic + " coefficient 1 -> 2.5");
        assertThat(audited("levelSubject.removed")).containsExactly(english + " coefficient 1");
        assertThat(audited("levelSubject.added")).containsExactly(chess + " coefficient not counted");
        assertThat(fixture.auditRows("levelSubjects.reordered")).hasSize(1);
    }

    // AC-8: a coefficient may wait, and the level says so
    @Test
    void save_missingCoefficient_incomplete() {
        fill(OWNER_A, level4Maths);
        JsonNode before = get(level4Maths);
        List<Map<String, Object>> items = items(before);
        items.get(0).put("coefficient", null);

        JsonNode after = Json.body(save(OWNER_A, level4Maths, before, items));

        assertThat(after.get("state").asString()).isEqualTo("INCOMPLETE");
        assertThat(after.get("coefficientTotal").asString()).isEqualTo("14");
        assertThat(states(Json.body(api.get(overviewUri(), OWNER_A, ORG_A)))).contains("4M INCOMPLETE 9 1 14");
        // the order did not change
        assertThat(fixture.auditRows("levelSubjects.reordered")).isEmpty();
    }

    // AC-7, AC-8: every wrong line is named, and nothing is saved
    @Test
    void save_wrongLines_400OnEachField() {
        fill(OWNER_A, level4Maths);
        JsonNode before = get(level4Maths);
        List<Map<String, Object>> items = items(before);
        items.get(0).put("coefficient", "0");
        items.get(1).put("coefficient", "20.01");
        items.get(2).put("counted", false);
        items.add(item(UUID.randomUUID().toString(), true, "1"));
        items.add(item((String) items.get(3).get("subjectId"), true, "1"));

        MvcTestResult result = save(OWNER_A, level4Maths, before, items);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains("{\"field\":\"subjects[0].coefficient\",\"code\":\"coefficient.outOfRange\"}")
                .contains("{\"field\":\"subjects[1].coefficient\",\"code\":\"coefficient.outOfRange\"}")
                .contains("{\"field\":\"subjects[2].coefficient\",\"code\":\"coefficient.notAllowed\"}")
                .contains("{\"field\":\"subjects[9].subjectId\",\"code\":\"subject.unknown\"}")
                .contains("{\"field\":\"subjects[10].subjectId\",\"code\":\"subject.repeated\"}");
        assertThat(get(level4Maths)).isEqualTo(before);

        items = items(before);
        items.get(0).put("coefficient", "1,5");
        MvcTestResult comma = save(OWNER_A, level4Maths, before, items);
        assertThat(Json.body(comma).get("errors").toString())
                .contains("{\"field\":\"subjects[0].coefficient\",\"code\":\"validation.format\"}");
    }

    // AC-10: the second person gets a conflict, and the first save stays
    @Test
    void save_staleVersion_409() {
        fill(OWNER_A, level4Maths);
        JsonNode before = get(level4Maths);
        List<Map<String, Object>> first = items(before);
        first.get(0).put("coefficient", "2");
        assertThat(save(OWNER_A, level4Maths, before, first)).hasStatusOk();
        List<Map<String, Object>> second = items(before);
        second.get(0).put("coefficient", "3");

        assertProblem(save(DIRECTOR_A1, level4Maths, before, second), HttpStatus.CONFLICT, "resource.conflict");

        assertThat(get(level4Maths).get("subjects").get(0).get("coefficient").asString())
                .isEqualTo("2");
    }

    // AC-10: two saves at the same moment, one wins
    @Test
    void save_sameMoment_oneWins() throws Exception {
        fill(OWNER_A, level4Maths);
        JsonNode before = get(level4Maths);
        List<CompletableFuture<MvcTestResult>> calls = Stream.of("2", "3")
                .map(coefficient -> {
                    List<Map<String, Object>> items = items(before);
                    items.get(0).put("coefficient", coefficient);
                    return CompletableFuture.supplyAsync(() -> save(OWNER_A, level4Maths, before, items));
                })
                .toList();

        List<Integer> statuses = new ArrayList<>();
        for (CompletableFuture<MvcTestResult> call : calls) {
            statuses.add(call.get(30, TimeUnit.SECONDS).getResponse().getStatus());
        }

        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
    }

    // AC-12: a year that has ended can be read, not changed
    @Test
    void pastYear_readOnly() {
        UUID past = structure.pastYear(ORG_A, ESTABLISHMENT_A1);
        UUID level = structure.level(ORG_A, ESTABLISHMENT_A1, past, PRIMARY_1, "1B");
        String uri = offeredLevels(ESTABLISHMENT_A1, past) + "/" + level + "/subjects";

        JsonNode body = Json.body(api.get(uri, OWNER_A, ORG_A));
        assertThat(body.get("open").asBoolean()).isFalse();
        assertProblem(
                api.put(uri, Map.of("version", 0, "subjects", List.of()), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.closed");
        assertProblem(
                api.post(
                        year(ESTABLISHMENT_A1, past) + "/usual-subjects",
                        Map.of("offeredLevelIds", List.of(level)),
                        OWNER_A,
                        ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.closed");
    }

    // Design, point 4: a level without classes can be unticked, its subjects go with it
    @Test
    void untickLevel_withoutClasses_subjectsDeleted() {
        fill(OWNER_A, level7, level4Maths);

        MvcTestResult result =
                api.put(offeredLevels(ESTABLISHMENT_A1, yearId), selection(level(PREPARATORY_7)), OWNER_A, ORG_A);

        assertThat(result).hasStatusOk();
        assertThat(structure.count("SELECT count(*) FROM level_subject")).isEqualTo(16);
    }

    // AC-1, AC-21, AC-23: preschool, unknown level, another school, another organization
    @Test
    void level_outOfReach_404Or403() {
        fill(OWNER_A, level7);
        String preschool = Json.body(api.get(offeredLevels(ESTABLISHMENT_A1, yearId), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();
        assertProblem(api.get(uri(preschool), OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "offeredLevel.notFound");
        assertProblem(fill(OWNER_A, preschool), HttpStatus.NOT_FOUND, "offeredLevel.notFound");
        assertProblem(fill(OWNER_A, UUID.randomUUID().toString()), HttpStatus.NOT_FOUND, "offeredLevel.notFound");
        assertProblem(
                api.get(year(ESTABLISHMENT_A2, yearId) + "/level-subjects", DIRECTOR_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertProblem(
                api.get(year(ESTABLISHMENT_A2, yearId) + "/level-subjects", OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "academicYear.notFound");

        JsonNode before = get(level7);
        assertProblem(api.get(overviewUri(), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(api.get(usualUri(), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(api.get(uri(level7), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        UUID yearB = structure.runningYear(ORG_B, ESTABLISHMENT_B1);
        String inB = offeredLevels(ESTABLISHMENT_B1, yearB) + "/" + level7 + "/subjects";
        assertProblem(api.get(inB, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "offeredLevel.notFound");
        assertProblem(
                api.put(inB, Map.of("version", 1, "subjects", List.of()), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "offeredLevel.notFound");
        assertProblem(
                api.post(
                        year(ESTABLISHMENT_B1, yearB) + "/usual-subjects",
                        Map.of("offeredLevelIds", List.of(level4Maths)),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "offeredLevel.notFound");
        assertThat(get(level7)).isEqualTo(before);
    }

    // AC-23: a subject of another school cannot enter a level, by the service and by the database
    @Test
    void save_subjectOfAnotherSchool_unknown() {
        String other = api.postJson(subjects(ESTABLISHMENT_A2), names("Échecs", "الشطرنج"), OWNER_A, ORG_A)
                .get("id")
                .asString();

        MvcTestResult result = save(OWNER_A, level7, get(level7), List.of(item(other, true, "1")));

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(texts(Json.body(result).get("errors"), "code")).containsExactly("subject.unknown");
    }

    // AC-24
    @Test
    void suspendedOrganization_readableNotWritable() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertThat(api.get(overviewUri(), OWNER_A, ORG_A)).hasStatusOk();
        assertProblem(fill(OWNER_A, level7), HttpStatus.FORBIDDEN, "organization.suspended");
    }

    // ------------------------------------------------------------------------------------- calls

    private String overviewUri() {
        return year(ESTABLISHMENT_A1, yearId) + "/level-subjects";
    }

    /** The call is blocked by a row that is not committed yet. */
    private void awaitWaitingLock(CompletableFuture<?> call) {
        Instant deadline = Instant.now().plusSeconds(20);
        while (Instant.now().isBefore(deadline)) {
            assertThat(call).as("waits for the other transaction").isNotDone();
            long waiting = fixture.owner()
                    .sql("SELECT count(*) FROM pg_locks WHERE NOT granted")
                    .query(Long.class)
                    .single();
            if (waiting > 0) {
                return;
            }
            LockSupport.parkNanos(Duration.ofMillis(20).toNanos());
        }
        throw new AssertionError("the call never waited for the other transaction");
    }

    private String usualUri() {
        return year(ESTABLISHMENT_A1, yearId) + "/usual-subjects";
    }

    private String uri(String levelId) {
        return offeredLevels(ESTABLISHMENT_A1, yearId) + "/" + levelId + "/subjects";
    }

    private JsonNode get(String levelId) {
        return Json.body(api.get(uri(levelId), OWNER_A, ORG_A));
    }

    private MvcTestResult fill(TenantFixture.TestUser caller, String... levelIds) {
        return api.post(usualUri(), Map.of("offeredLevelIds", List.of(levelIds)), caller, ORG_A);
    }

    private MvcTestResult save(
            TenantFixture.TestUser caller, String levelId, JsonNode read, List<Map<String, Object>> items) {
        return api.put(uri(levelId), Map.of("version", read.get("version").asLong(), "subjects", items), caller, ORG_A);
    }

    private JsonNode schoolSubjects() {
        return Json.body(api.get(subjects(ESTABLISHMENT_A1), OWNER_A, ORG_A)).get("content");
    }

    private static List<Map<String, Object>> items(JsonNode read) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode line : read.get("subjects")) {
            JsonNode coefficient = line.get("coefficient");
            items.add(item(
                    line.get("subjectId").asString(),
                    line.get("counted").asBoolean(),
                    coefficient.isNull() ? null : coefficient.asString()));
        }
        return items;
    }

    private static Map<String, Object> item(String subjectId, boolean counted, String coefficient) {
        Map<String, Object> item = new HashMap<>();
        item.put("subjectId", subjectId);
        item.put("counted", counted);
        item.put("coefficient", coefficient);
        return item;
    }

    /** {@code code STATE subjects missing total} of each level. */
    private static List<String> states(JsonNode overview) {
        List<String> found = new ArrayList<>();
        for (JsonNode line : overview.get("levels")) {
            found.add(String.join(
                    " ",
                    line.get("level").get("shortCode").asString(),
                    line.get("state").asString(),
                    line.get("subjectCount").toString(),
                    line.get("missingCoefficients").toString(),
                    line.get("coefficientTotal").asString()));
        }
        return found;
    }

    private List<String> audited(String action) {
        return fixture.auditRows(action).stream()
                .map(row -> row.get("target_id") + " " + row.get("reason"))
                .toList();
    }
}
