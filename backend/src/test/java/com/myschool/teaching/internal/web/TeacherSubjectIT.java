package com.myschool.teaching.internal.web;

import static com.myschool.testsupport.EnrollmentTestData.TODAY;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TeachingSchool.MY_CLASSES;
import static com.myschool.testsupport.TeachingSchool.TEACHER;
import static com.myschool.testsupport.TeachingSchool.classesOf;
import static com.myschool.testsupport.TeachingSchool.teachersOf;
import static com.myschool.testsupport.TeachingSchool.texts;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.TeachingSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-201 AC-11, AC-13 to AC-24: what a teacher gives in their classes, who sees it, and how it ends. */
@TenantIsolationTest
@RequiredArgsConstructor
class TeacherSubjectIT {

    private static final TestUser NADIA = StaffSchool.person("nadia", "Nadia K.");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private TeachingSchool school;
    private ApiCalls api;
    /** Ids of the subjects of 1B and 2B, by French name. */
    private Map<String, UUID> of1B;

    private Map<String, UUID> of2B;

    @BeforeEach
    void setUp() {
        school = new TeachingSchool(fixture, mvc);
        api = new ApiCalls(mvc, fixture);
        assertThat(api.post(
                        ApiCalls.year(ESTABLISHMENT_A1, school.year1) + "/usual-subjects",
                        Map.of("offeredLevelIds", List.of(school.level1, school.level2)),
                        OWNER_A,
                        ORG_A))
                .hasStatusOk();
        of1B = subjectIds(school.level1);
        of2B = subjectIds(school.level2);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B2);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class2B1);
    }

    // AC-13, AC-15, AC-22: from today, in the order of the report card; the other classes say nothing yet
    @Test
    void set_twoSubjects_givenFromTodayAndAudited() {
        MvcTestResult result = set(DIRECTOR_A1, List.of(school.class1B1), of1B.get("Mathématiques"), of1B.get("Arabe"));

        assertThat(result).hasStatusOk();
        assertThat(given(Json.body(result))).containsExactly("1B1: Arabe, Mathématiques", "1B2: ", "2B1: ");
        assertThat(Json.body(school.get(OWNER_A, classesOf(ESTABLISHMENT_A1, TEACHER.id()))))
                .isEqualTo(Json.body(result));
        assertThat(count("from_date = ? AND to_date IS NULL", TODAY)).isEqualTo(2);
        assertThat(fixture.auditRows("teacherSubject.added")).hasSize(2).allSatisfy(row -> {
            assertThat(row)
                    .containsEntry("target_type", "LEVEL_SUBJECT")
                    .containsEntry("context_id", TEACHER.id())
                    .containsEntry("reason", "class " + school.class1B1);
            assertThat(row.toString()).doesNotContain("Amine", "Arabe", TEACHER.email());
        });
    }

    // AC-13, AC-18: only the difference is written, and what ends keeps its dates; the same day too
    @Test
    void set_again_onlyTheDifference() {
        set(OWNER_A, List.of(school.class1B1), of1B.get("Arabe"), of1B.get("Mathématiques"));
        set(OWNER_A, List.of(school.class1B1), of1B.get("Arabe"), of1B.get("Lecture"));

        assertThat(givenIn("1B1")).isEqualTo("1B1: Arabe, Lecture");
        assertThat(count("to_date = ?", TODAY)).isEqualTo(1);
        assertThat(fixture.auditRows("teacherSubject.added")).hasSize(3);
        assertThat(fixture.auditRows("teacherSubject.removed")).hasSize(1);

        set(OWNER_A, List.of(school.class1B1), of1B.get("Mathématiques"));
        assertThat(givenIn("1B1")).isEqualTo("1B1: Mathématiques");
        assertThat(count("true")).isEqualTo(4);

        // AC-15: nothing ticked is "not said yet"; the class stays
        assertThat(set(OWNER_A, List.of(school.class1B1))).hasStatusOk();
        assertThat(givenIn("1B1")).isEqualTo("1B1: ");
        assertThat(school.openLinks(TEACHER)).contains("1B1");
    }

    // AC-14 and "Les mêmes matières aussi dans": every class gets exactly this list
    @Test
    void set_severalClassesOfOneLevel_sameList() {
        set(OWNER_A, List.of(school.class1B2), of1B.get("Lecture"));

        MvcTestResult result =
                set(OWNER_A, List.of(school.class1B1, school.class1B2), of1B.get("Arabe"), of1B.get("Mathématiques"));

        assertThat(given(Json.body(result)))
                .containsExactly("1B1: Arabe, Mathématiques", "1B2: Arabe, Mathématiques", "2B1: ");

        assertThat(set(OWNER_A, List.of(school.class1B1), of1B.values().toArray(UUID[]::new)))
                .hasStatusOk();
        assertThat(givenIn("1B1").split(", ")).hasSize(9);
    }

    // AC-17: all or none
    @Test
    void set_wrongClassOrSubject_refusedNothingSaved() {
        UUID arabic = of1B.get("Arabe");
        MvcTestResult levels = set(OWNER_A, List.of(school.class1B1, school.class2B1), arabic);
        assertProblem(levels, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(texts(Json.body(levels).get("errors"), "code")).containsExactly("class.levelsDiffer");

        for (UUID subject : List.of(of2B.get("Arabe"), UUID.randomUUID())) {
            assertProblem(
                    set(OWNER_A, List.of(school.class1B1), arabic, subject), HttpStatus.NOT_FOUND, "subject.notFound");
        }
        school.take(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B2);
        for (UUID notHeld : List.of(school.class1B2, school.class7B1, UUID.randomUUID())) {
            assertProblem(
                    set(OWNER_A, List.of(school.class1B1, notHeld), arabic), HttpStatus.NOT_FOUND, "class.notFound");
        }
        assertThat(count("true")).isZero();
    }

    // ADR-0031 §5: the database refuses a subject of another level, whatever the code does
    @Test
    void database_subjectOfAnotherLevel_refused() {
        assertThatThrownBy(() -> school.structure.update(
                        "INSERT INTO teacher_class_subject (tenant_id, teacher_class_id, school_class_id,"
                                + " offered_level_id, level_subject_id, from_date)"
                                + " SELECT tenant_id, id, school_class_id, ?, ?, ? FROM teacher_class"
                                + " WHERE school_class_id = ?",
                        school.level1,
                        of2B.get("Arabe"),
                        TODAY,
                        school.class1B1))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fk_teacher_class_subject_level_subject");
    }

    // AC-16, AC-19: several teachers for a subject; what each office role receives
    @Test
    void teachersOfClass_subjectsWithTeachers_namesOnlyForTheOffice() {
        teachesToo(NADIA, school.class1B1);
        UUID arabic = of1B.get("Arabe");
        set(OWNER_A, List.of(school.class1B1), arabic, of1B.get("Mathématiques"));
        String uri = teachersOf(ESTABLISHMENT_A1, school.year1, school.class1B1);

        JsonNode before = Json.body(school.get(OWNER_A, uri));
        assertThat(texts(before.get("content"), "displayName")).containsExactly("Amine G.", "Nadia K.");
        assertThat(before.get("content").get(0).get("hasSubject").asBoolean()).isTrue();
        assertThat(before.get("content").get(1).get("hasSubject").asBoolean()).isFalse();

        assertThat(api.put(subjectsOf(NADIA), body(List.of(school.class1B1), arabic), OWNER_A, ORG_A))
                .hasStatusOk();
        coefficient(school.level1, "Arabe", "1.5");

        for (TestUser caller : List.of(OWNER_A, DIRECTOR_A1, SECRETARY_A1, ACCOUNTANT_A1)) {
            JsonNode subjects = Json.body(school.get(caller, uri)).get("subjects");
            assertThat(subjects).hasSize(9);
            JsonNode first = subjects.get(0);
            assertThat(first.get("names").get("nameFr").asString()).isEqualTo("Arabe");
            assertThat(first.get("names").get("nameAr").asString()).isEqualTo("العربية");
            assertThat(first.get("coefficient").asString()).isEqualTo("1.5");
            assertThat(texts(first.get("teachers"), "displayName")).containsExactly("Amine G.", "Nadia K.");
            assertThat(subjects.get(1).get("teachers")).isEmpty();
        }
        for (TestUser caller : List.of(SECRETARY_A1, ACCOUNTANT_A1)) {
            assertThat(Json.body(school.get(caller, uri)).toString())
                    .doesNotContain(
                            "@test.local", TEACHER.id().toString(), NADIA.id().toString());
        }
    }

    // AC-20: their own subjects, both names, never a coefficient or a colleague
    @Test
    void myClasses_ownSubjectsNamesOnly() {
        teachesToo(NADIA, school.class1B1);
        coefficient(school.level1, "Arabe", "1.5");
        set(OWNER_A, List.of(school.class1B1), of1B.get("Mathématiques"), of1B.get("Arabe"));
        api.put(subjectsOf(NADIA), body(List.of(school.class1B1), of1B.get("Lecture")), OWNER_A, ORG_A);

        JsonNode mine = Json.body(school.get(TEACHER, MY_CLASSES));
        assertThat(given(mine.get("schools").get(0))).containsExactly("1B1: Arabe, Mathématiques", "1B2: ", "2B1: ");
        assertThat(mine.toString()).contains("الرياضيات").doesNotContain("coefficient", "1.5", "Lecture", "Nadia");

        JsonNode one = Json.body(school.myClass(TEACHER, school.class1B1));
        assertThat(texts(one.get("subjects"), "nameFr")).containsExactly("Arabe", "Mathématiques");
        assertThat(one.get("subjects").get(0).propertyNames()).containsExactlyInAnyOrder("nameFr", "nameAr");
    }

    // AC-18: the subjects end with the class, however it ends, in the same transaction
    @Test
    void classEnds_subjectsEndToo() {
        set(OWNER_A, List.of(school.class1B1, school.class1B2), of1B.get("Arabe"));
        set(OWNER_A, List.of(school.class2B1), of2B.get("Arabe"));

        school.take(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1);
        assertThat(count("to_date IS NULL")).isEqualTo(2);

        assertThat(api.patch(
                        ApiCalls.classes(ESTABLISHMENT_A1, school.year1) + "/" + school.class1B2,
                        Map.of("version", 0, "active", false),
                        OWNER_A,
                        ORG_A))
                .hasStatusOk();
        assertThat(count("to_date IS NULL")).isEqualTo(1);

        assertThat(school.staff.stop(DIRECTOR_A1, TEACHER.id())).hasStatusOk();
        assertThat(count("to_date IS NULL")).isZero();
        assertThat(fixture.auditRows("teacherSubject.removed")).hasSize(3);
    }

    // AC-18: a class given again starts without a subject
    @Test
    void classGivenAgain_subjectsDoNotComeBack() {
        set(OWNER_A, List.of(school.class1B1), of1B.get("Arabe"));
        school.take(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1);

        school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1);

        assertThat(givenIn("1B1")).isEqualTo("1B1: ");
    }

    // AC-11: refused until the withdrawal is confirmed by name, and nothing else of the save is kept
    @Test
    void removeFromLevel_teacherHasIt_confirmationNeeded() {
        UUID arabic = of1B.get("Arabe");
        set(OWNER_A, List.of(school.class1B1, school.class1B2), arabic);
        JsonNode read = level(school.level1);
        assertThat(read.get("subjects").get(0).get("teacherCount").asInt()).isEqualTo(1);

        MvcTestResult refused = saveWithout(school.level1, read, List.of(), arabic, of1B.get("Lecture"));
        assertProblem(refused, HttpStatus.CONFLICT, "subject.inUse");
        assertThat(texts(Json.body(refused).get("errors"), "field")).containsExactly("subjects[" + arabic + "]");
        assertThat(level(school.level1)).isEqualTo(read);

        JsonNode who = Json.body(api.get(whoHas(school.level1, arabic), DIRECTOR_A1, ORG_A));
        assertThat(who.get("content")).singleElement().satisfies(teacher -> {
            assertThat(teacher.get("displayName").asString()).isEqualTo("Amine G.");
            assertThat(teacher.get("classNames").toString()).isEqualTo("[\"1B1\",\"1B2\"]");
        });

        assertThat(saveWithout(school.level1, read, List.of(arabic), arabic)).hasStatusOk();
        assertThat(subjectIds(school.level1)).hasSize(8).doesNotContainKey("Arabe");
        assertThat(givenIn("1B1")).isEqualTo("1B1: ");
        assertThat(count("to_date = ?", TODAY)).isEqualTo(2);
        assertThat(school.openLinks(TEACHER)).contains("1B1", "1B2");
        // hidden, not deleted
        assertThat(school.structure.count("SELECT count(*) FROM level_subject WHERE NOT active"))
                .isEqualTo(1);
        assertProblem(api.get(whoHas(school.level1, arabic), OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "subject.notFound");
        assertProblem(set(OWNER_A, List.of(school.class1B1), arabic), HttpStatus.NOT_FOUND, "subject.notFound");
    }

    // AC-11: put back with the same id; its teachers are chosen again. A teacher of the past needs no confirmation
    @Test
    void putBack_sameSubject_withoutItsTeachers() {
        UUID arabic = of1B.get("Arabe");
        set(OWNER_A, List.of(school.class1B1), arabic);
        set(OWNER_A, List.of(school.class1B1));
        JsonNode full = level(school.level1);

        assertThat(saveWithout(school.level1, full, List.of(), arabic)).hasStatusOk();
        assertThat(subjectIds(school.level1)).doesNotContainKey("Arabe");

        JsonNode now = level(school.level1);
        assertThat(api.put(levelUri(school.level1), saveBody(now, items(full), List.of()), OWNER_A, ORG_A))
                .hasStatusOk();
        assertThat(subjectIds(school.level1)).containsEntry("Arabe", arabic);
        assertThat(givenIn("1B1")).isEqualTo("1B1: ");
    }

    // ADR-0031 §6: when the subjects of the teachers cannot be closed, the subject does not leave the level
    @Test
    void removeFromLevel_teachersCannotBeClosed_nothingSaved() {
        UUID arabic = of1B.get("Arabe");
        set(OWNER_A, List.of(school.class1B1), arabic);
        JsonNode read = level(school.level1);
        school.structure.update("ALTER TABLE teacher_class_subject ADD CONSTRAINT ck_test CHECK (to_date IS NULL)");
        try {
            assertThat(saveWithout(school.level1, read, List.of(arabic), arabic)
                            .getResponse()
                            .getStatus())
                    .isGreaterThanOrEqualTo(400);
        } finally {
            school.structure.update("ALTER TABLE teacher_class_subject DROP CONSTRAINT ck_test");
        }

        assertThat(level(school.level1)).isEqualTo(read);
        assertThat(givenIn("1B1")).isEqualTo("1B1: Arabe");
    }

    // Whatever comes first, no teacher keeps a subject that left the level, or a class that stopped
    @Test
    void set_whileSubjectOrAccessStops_nothingLeftOpen() {
        UUID arabic = of1B.get("Arabe");
        JsonNode read = level(school.level1);
        together(
                () -> set(OWNER_A, List.of(school.class1B1), arabic),
                () -> saveWithout(school.level1, read, List.of(arabic), arabic));
        assertThat(school.structure.count("SELECT count(*) FROM teacher_class_subject s JOIN level_subject l"
                        + " ON l.id = s.level_subject_id WHERE s.to_date IS NULL AND NOT l.active"))
                .isZero();
        assertThat(subjectIds(school.level1)).doesNotContainKey("Arabe");

        together(
                () -> set(OWNER_A, List.of(school.class2B1), of2B.get("Arabe")),
                () -> school.staff.stop(DIRECTOR_A1, TEACHER.id()));
        assertThat(count("to_date IS NULL")).isZero();
    }

    // AC-16: the same list at the same moment gives one row per subject
    @Test
    void set_sameMoment_oneRowEach() {
        together(
                () -> set(OWNER_A, List.of(school.class1B1), of1B.get("Arabe"), of1B.get("Lecture")),
                () -> set(DIRECTOR_A1, List.of(school.class1B1), of1B.get("Lecture"), of1B.get("Arabe")));

        assertThat(givenIn("1B1")).isEqualTo("1B1: Arabe, Lecture");
        assertThat(count("true")).isEqualTo(2);
    }

    // AC-12, AC-17: no access in this school, year ended
    @Test
    void set_noAccessOrEndedYear_409() {
        assertProblem(
                api.put(subjectsOf(SECRETARY_A1), body(List.of(school.class1B1)), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "teacher.noAccess");
        school.structure.update(
                "UPDATE academic_year SET start_date = ?, end_date = ? WHERE id = ?",
                TODAY.minusDays(300),
                TODAY.minusDays(1),
                school.year1);
        assertProblem(
                set(OWNER_A, List.of(school.class1B1), of1B.get("Arabe")), HttpStatus.CONFLICT, "academicYear.closed");
    }

    // AC-21, AC-24
    @Test
    void writes_otherRolesOtherSchoolOrSuspended_403() {
        UUID arabic = of1B.get("Arabe");
        for (TestUser caller : List.of(SECRETARY_A1, ACCOUNTANT_A1, TEACHER)) {
            assertProblem(set(caller, List.of(school.class1B1), arabic), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertProblem(
                    api.get(whoHas(school.level1, arabic), caller, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
        assertProblem(
                api.put(
                        ApiCalls.establishment(ESTABLISHMENT_A2) + "/teachers/" + TEACHER.id() + "/subjects",
                        body(List.of(school.class7B1)),
                        DIRECTOR_A1,
                        ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");
        assertProblem(set(OWNER_A, List.of(school.class1B1), arabic), HttpStatus.FORBIDDEN, "organization.suspended");
    }

    // AC-23: the owner of B, with ids of A, in both schools
    @Test
    void everyCall_otherOrganization_nothingReadNorChanged() {
        UUID arabic = of1B.get("Arabe");
        set(OWNER_A, List.of(school.class1B1), arabic);
        for (UUID establishment : List.of(ESTABLISHMENT_A1, ESTABLISHMENT_B1)) {
            String base = ApiCalls.establishment(establishment);
            for (MvcTestResult result : List.of(
                    api.put(
                            base + "/teachers/" + TEACHER.id() + "/subjects",
                            body(List.of(school.class1B1)),
                            OWNER_B,
                            ORG_B),
                    api.get(
                            ApiCalls.offeredLevels(establishment, school.year1) + "/" + school.level1 + "/subjects/"
                                    + arabic + "/teachers",
                            OWNER_B,
                            ORG_B))) {
                assertThat(result.getResponse().getStatus()).isIn(404, 409);
                assertThat(Json.body(result).toString()).doesNotContain("Amine", "1B1", "Arabe");
            }
        }
        assertThat(givenIn("1B1")).isEqualTo("1B1: Arabe");
    }

    // ------------------------------------------------------------------------------------- calls

    private static String subjectsOf(TestUser teacher) {
        return ApiCalls.establishment(ESTABLISHMENT_A1) + "/teachers/" + teacher.id() + "/subjects";
    }

    private static Map<String, Object> body(List<UUID> classIds, UUID... levelSubjectIds) {
        return Map.of("schoolClassIds", classIds, "levelSubjectIds", List.of(levelSubjectIds));
    }

    private MvcTestResult set(TestUser caller, List<UUID> classIds, UUID... levelSubjectIds) {
        return api.put(subjectsOf(TEACHER), body(classIds, levelSubjectIds), caller, ORG_A);
    }

    private void teachesToo(TestUser teacher, UUID classId) {
        school.staff.create(teacher);
        school.staff.access(ORG_A, teacher, "TEACHER", ESTABLISHMENT_A1);
        school.has(teacher, ESTABLISHMENT_A1, school.year1, classId);
    }

    private String levelUri(UUID levelId) {
        return ApiCalls.offeredLevels(ESTABLISHMENT_A1, school.year1) + "/" + levelId + "/subjects";
    }

    private String whoHas(UUID levelId, UUID levelSubjectId) {
        return levelUri(levelId) + "/" + levelSubjectId + "/teachers";
    }

    private JsonNode level(UUID levelId) {
        return Json.body(api.get(levelUri(levelId), OWNER_A, ORG_A));
    }

    private Map<String, UUID> subjectIds(UUID levelId) {
        Map<String, UUID> found = new HashMap<>();
        level(levelId)
                .get("subjects")
                .forEach(line -> found.put(
                        line.get("names").get("nameFr").asString(),
                        UUID.fromString(line.get("id").asString())));
        return found;
    }

    private static List<Map<String, Object>> items(JsonNode read, UUID... without) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode line : read.get("subjects")) {
            if (Arrays.asList(without).contains(UUID.fromString(line.get("id").asString()))) {
                continue;
            }
            Map<String, Object> item = new HashMap<>();
            item.put("subjectId", line.get("subjectId").asString());
            item.put("counted", line.get("counted").asBoolean());
            item.put(
                    "coefficient",
                    line.get("coefficient").isNull()
                            ? null
                            : line.get("coefficient").asString());
            items.add(item);
        }
        return items;
    }

    private static Map<String, Object> saveBody(JsonNode read, List<Map<String, Object>> items, List<UUID> confirmed) {
        return Map.of("version", read.get("version").asLong(), "subjects", items, "confirmedWithdrawals", confirmed);
    }

    private MvcTestResult saveWithout(UUID levelId, JsonNode read, List<UUID> confirmed, UUID... without) {
        return api.put(levelUri(levelId), saveBody(read, items(read, without), confirmed), OWNER_A, ORG_A);
    }

    private void coefficient(UUID levelId, String nameFr, String coefficient) {
        JsonNode read = level(levelId);
        List<Map<String, Object>> items = items(read);
        for (int i = 0; i < items.size(); i++) {
            if (nameFr.equals(
                    read.get("subjects").get(i).get("names").get("nameFr").asString())) {
                items.get(i).put("coefficient", coefficient);
            }
        }
        assertThat(api.put(levelUri(levelId), saveBody(read, items, List.of()), OWNER_A, ORG_A))
                .hasStatusOk();
    }

    /** {@code class: subjects} of an answer with classes. */
    private static List<String> given(JsonNode answer) {
        List<String> found = new ArrayList<>();
        for (JsonNode item : answer.get("classes")) {
            List<String> names = new ArrayList<>();
            for (JsonNode subject : item.get("subjects")) {
                JsonNode both = subject.has("names") ? subject.get("names") : subject;
                names.add(both.get("nameFr").asString());
            }
            found.add(item.get("name").asString() + ": " + String.join(", ", names));
        }
        return found;
    }

    private String givenIn(String className) {
        return given(Json.body(school.get(OWNER_A, classesOf(ESTABLISHMENT_A1, TEACHER.id())))).stream()
                .filter(line -> line.startsWith(className + ":"))
                .findFirst()
                .orElseThrow();
    }

    private long count(String where, Object... params) {
        return school.structure.count("SELECT count(*) FROM teacher_class_subject WHERE " + where, params);
    }

    private static void together(Supplier<MvcTestResult> first, Supplier<MvcTestResult> second) {
        CyclicBarrier start = new CyclicBarrier(2);
        CompletableFuture<MvcTestResult> a = CompletableFuture.supplyAsync(() -> after(start, first));
        CompletableFuture<MvcTestResult> b = CompletableFuture.supplyAsync(() -> after(start, second));
        for (MvcTestResult result : List.of(a.join(), b.join())) {
            assertThat(result.getResponse().getStatus()).isIn(200, 404, 409);
        }
    }

    private static MvcTestResult after(CyclicBarrier start, Supplier<MvcTestResult> call) {
        try {
            start.await();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        return call.get();
    }
}
