package com.myschool.teaching.internal.web;

import static com.myschool.testsupport.EnrollmentTestData.TODAY;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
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

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.TeachingSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-111 AC-6 to AC-10 and AC-17 to AC-21: the classes that a school gives to a teacher, and how they end. */
@TenantIsolationTest
@RequiredArgsConstructor
class TeacherClassIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private TeachingSchool school;
    private ApiCalls api;

    @BeforeEach
    void setUp() {
        school = new TeachingSchool(fixture, mvc);
        api = new ApiCalls(mvc, fixture);
    }

    // AC-6, AC-19: from today, by level then name, one audit event per class with ids only
    @Test
    void add_severalClasses_givenFromToday() {
        MvcTestResult result =
                school.give(DIRECTOR_A1, ESTABLISHMENT_A1, TEACHER, school.class2B1, school.class1B2, school.class1B1);

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        assertThat(body.get("open").asBoolean()).isTrue();
        assertThat(body.get("academicYearId").asString()).isEqualTo(school.year1.toString());
        assertThat(texts(body.get("classes"), "name")).containsExactlyInAnyOrder("1B1", "1B2", "2B1");
        assertThat(texts(body.get("classes"), "since")).containsOnly(TODAY.toString());
        assertThat(Json.body(school.get(OWNER_A, classesOf(ESTABLISHMENT_A1, TEACHER.id()))))
                .isEqualTo(body);
        assertThat(fixture.auditRows("teacherClass.added"))
                .hasSize(3)
                .allSatisfy(row -> assertThat(row)
                        .containsEntry("outcome", "ok")
                        .containsEntry("tenant_id", ORG_A)
                        .containsEntry("actor_user_id", DIRECTOR_A1.id())
                        .containsEntry("target_type", "SCHOOL_CLASS")
                        .containsEntry("context_type", "APP_USER")
                        .containsEntry("context_id", TEACHER.id()))
                .extracting(row -> row.get("target_id"))
                .containsExactlyInAnyOrder(school.class1B1, school.class1B2, school.class2B1);
    }

    // AC-8: again changes nothing; several teachers in one class
    @Test
    void add_classAlreadyHeldOrOfAnotherTeacher_ok() {
        TestUser other = StaffSchool.person("nadia", "Nadia K.");
        school.staff.create(other);
        school.staff.access(ORG_A, other, "TEACHER", ESTABLISHMENT_A1);
        school.give(OWNER_A, ESTABLISHMENT_A1, other, school.class1B1);

        school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1);
        assertThat(school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1, school.class1B2))
                .hasStatus(HttpStatus.OK);

        assertThat(school.openLinks(TEACHER)).containsExactly("1B1", "1B2");
        assertThat(school.openLinks(other)).containsExactly("1B1");
        assertThat(fixture.auditRows("teacherClass.added")).hasSize(3);
    }

    // AC-7: all or none
    @Test
    void add_classThatCannotBeChosen_404NothingGiven() {
        UUID next = school.structure.nextYear(ORG_A, ESTABLISHMENT_A1);
        UUID nextLevel = school.structure.level(
                ORG_A, ESTABLISHMENT_A1, next, com.myschool.testsupport.CatalogIds.PRIMARY_1, "1B");
        UUID nextClass = school.structure.schoolClass(ORG_A, ESTABLISHMENT_A1, next, nextLevel, "1B1", null);
        school.structure.update("UPDATE school_class SET active = false WHERE id = ?", school.class2B1);
        UUID classOfB = fixture.insertStructure(ORG_B, ESTABLISHMENT_B1).classId();

        for (UUID refused : List.of(school.class7B1, nextClass, school.class2B1, classOfB, UUID.randomUUID())) {
            assertProblem(
                    school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1, refused),
                    HttpStatus.NOT_FOUND,
                    "class.notFound");
        }

        assertThat(school.openLinks(TEACHER)).isEmpty();
        assertThat(fixture.auditRows("teacherClass.added"))
                .hasSize(5)
                .allSatisfy(row -> assertThat(row).containsEntry("outcome", "error"));
    }

    // AC-7: no active TEACHER access in this school
    @Test
    void anyCall_personWhoDoesNotTeachThere_409() {
        for (TestUser person : List.of(SECRETARY_A1, OWNER_B, TenantFixture.TEACHER_A)) {
            assertProblem(
                    school.give(OWNER_A, ESTABLISHMENT_A1, person, school.class1B1),
                    HttpStatus.CONFLICT,
                    "teacher.noAccess");
        }
        assertProblem(
                school.give(OWNER_A, ESTABLISHMENT_A2, TEACHER, school.class7B1),
                HttpStatus.CONFLICT,
                "teacher.noAccess");
        assertProblem(
                school.get(OWNER_A, classesOf(ESTABLISHMENT_A2, TEACHER.id())),
                HttpStatus.CONFLICT,
                "teacher.noAccess");
        assertThat(school.staff.count("SELECT count(*) FROM teacher_class")).isZero();
    }

    // AC-7: the current year has ended, or there is none
    @Test
    void addAndRemove_endedYearOrNoYear_409() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.structure.update(
                "UPDATE academic_year SET start_date = ?, end_date = ? WHERE id = ?",
                TODAY.minusDays(300),
                TODAY.minusDays(1),
                school.year1);

        assertProblem(
                school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B2),
                HttpStatus.CONFLICT,
                "academicYear.closed");
        assertProblem(
                school.take(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1),
                HttpStatus.CONFLICT,
                "academicYear.closed");
        JsonNode list = Json.body(school.get(OWNER_A, classesOf(ESTABLISHMENT_A1, TEACHER.id())));
        assertThat(list.get("open").asBoolean()).isFalse();
        assertThat(texts(list.get("classes"), "name")).containsExactly("1B1");
    }

    // AC-6: closed today with its dates kept; a second time it is no longer there; it can be given again
    @Test
    void remove_heldClass_closedToday() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B2);

        MvcTestResult result = school.take(DIRECTOR_A1, ESTABLISHMENT_A1, TEACHER, school.class1B1);

        assertThat(texts(Json.body(result).get("classes"), "name")).containsExactly("1B2");
        assertThat(school.staff.count("SELECT count(*) FROM teacher_class WHERE to_date = ?", TODAY))
                .isEqualTo(1);
        assertThat(fixture.auditRows("teacherClass.removed"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "ok")
                        .containsEntry("target_id", school.class1B1)
                        .containsEntry("context_id", TEACHER.id()));
        assertProblem(
                school.take(DIRECTOR_A1, ESTABLISHMENT_A1, TEACHER, school.class1B1),
                HttpStatus.NOT_FOUND,
                "class.notFound");
        assertThat(school.give(DIRECTOR_A1, ESTABLISHMENT_A1, TEACHER, school.class1B1))
                .hasStatus(HttpStatus.OK);
        assertThat(school.openLinks(TEACHER)).containsExactly("1B1", "1B2");
    }

    // AC-9: the office reads the names only; another school is refused
    @Test
    void writes_otherRolesOrAnotherSchool_403() {
        school.staff.access(ORG_A, TEACHER, "TEACHER", ESTABLISHMENT_A2);
        for (TestUser caller : List.of(SECRETARY_A1, ACCOUNTANT_A1, TEACHER)) {
            assertProblem(
                    school.give(caller, ESTABLISHMENT_A1, TEACHER, school.class1B1),
                    HttpStatus.FORBIDDEN,
                    "auth.forbidden");
            assertProblem(
                    school.take(caller, ESTABLISHMENT_A1, TEACHER, school.class1B1),
                    HttpStatus.FORBIDDEN,
                    "auth.forbidden");
        }
        assertProblem(
                school.give(DIRECTOR_A1, ESTABLISHMENT_A2, TEACHER, school.class7B1),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-10: names for the office; e-mail and id for those who manage the staff
    @Test
    void teachersOfClass_namesOnlyForSecretaryAndAccountant() {
        TestUser unnamed = StaffSchool.person("zz.unnamed", "zz.unnamed@test.local");
        school.staff.create(unnamed);
        school.staff.access(ORG_A, unnamed, "TEACHER", ESTABLISHMENT_A1);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(unnamed, ESTABLISHMENT_A1, school.year1, school.class1B1);
        String uri = teachersOf(ESTABLISHMENT_A1, school.year1, school.class1B1);

        for (TestUser caller : List.of(SECRETARY_A1, ACCOUNTANT_A1)) {
            MvcTestResult result = school.get(caller, uri);
            assertThat(texts(Json.body(result).get("content"), "displayName")).containsExactly("Amine G.", null);
            assertThat(Json.body(result).toString())
                    .doesNotContain("@test.local", TEACHER.id().toString());
        }
        for (TestUser caller : List.of(OWNER_A, DIRECTOR_A1)) {
            JsonNode content = Json.body(school.get(caller, uri)).get("content");
            assertThat(texts(content, "email")).containsExactly(TEACHER.email(), unnamed.email());
            assertThat(texts(content, "userId"))
                    .containsExactly(TEACHER.id().toString(), unnamed.id().toString());
        }
        assertProblem(school.get(TEACHER, uri), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                school.get(OWNER_A, teachersOf(ESTABLISHMENT_A2, school.year2, school.class1B1)),
                HttpStatus.NOT_FOUND,
                "class.notFound");
    }

    // AC-17: stopped, removed or changed: the classes of that school only; nothing comes back with the access
    @Test
    void accessEnds_classesOfThatSchoolClosed() {
        UUID access2 = school.staff.access(ORG_A, TEACHER, "TEACHER", ESTABLISHMENT_A2);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B2);
        school.has(TEACHER, ESTABLISHMENT_A2, school.year2, school.class7B1);

        assertThat(school.staff.change(OWNER_A, TEACHER.id(), school.access1, 0, "SECRETARY", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.OK);
        assertThat(school.openLinks(TEACHER)).containsExactly("7B1");
        assertThat(fixture.auditRows("teacherClass.removed")).hasSize(2);

        assertThat(school.staff.remove(OWNER_A, TEACHER.id(), access2, 0)).hasStatus(HttpStatus.OK);
        assertThat(school.openLinks(TEACHER)).isEmpty();

        assertThat(school.staff.add(OWNER_A, TEACHER.id(), "TEACHER", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.CREATED);
        assertThat(school.openLinks(TEACHER)).isEmpty();
    }

    @Test
    void stop_everyClassClosed() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);

        assertThat(school.staff.stop(DIRECTOR_A1, TEACHER.id())).hasStatus(HttpStatus.OK);

        assertThat(school.openLinks(TEACHER)).isEmpty();
    }

    // ADR-0029 §6: when the classes cannot be closed, the access is not stopped either
    @Test
    void stop_classesCannotBeClosed_accessStays() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.structure.update("ALTER TABLE teacher_class ADD CONSTRAINT ck_test CHECK (to_date IS NULL)");
        try {
            assertThat(school.staff.stop(OWNER_A, TEACHER.id()).getResponse().getStatus())
                    .isGreaterThanOrEqualTo(400);
        } finally {
            school.structure.update("ALTER TABLE teacher_class DROP CONSTRAINT ck_test");
        }

        assertThat(school.staff.activeAccesses(TEACHER.id())).containsExactly("TEACHER@" + ESTABLISHMENT_A1);
        assertThat(school.openLinks(TEACHER)).containsExactly("1B1");
    }

    // AC-18: a class, and a level with its classes
    @Test
    void deactivate_classOrLevel_teachersRemoved() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B2);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class2B1);
        Map<String, Object> off = Map.of("version", 0, "active", false);

        assertThat(api.patch(
                        ApiCalls.classes(ESTABLISHMENT_A1, school.year1) + "/" + school.class2B1, off, OWNER_A, ORG_A))
                .hasStatus(HttpStatus.OK);
        assertThat(school.openLinks(TEACHER)).containsExactly("1B1", "1B2");

        assertThat(api.patch(
                        ApiCalls.offeredLevels(ESTABLISHMENT_A1, school.year1) + "/" + school.level1,
                        off,
                        OWNER_A,
                        ORG_A))
                .hasStatus(HttpStatus.OK);
        assertThat(school.openLinks(TEACHER)).isEmpty();
        assertThat(fixture.auditRows("teacherClass.removed")).hasSize(3);
    }

    // AC-18: also when the teacher no longer has it
    @Test
    void deleteClass_hasOrHadTeacher_409() {
        school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1);
        school.take(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1);

        assertProblem(
                api.delete(
                        ApiCalls.classes(ESTABLISHMENT_A1, school.year1) + "/" + school.class1B1 + "?version=0",
                        OWNER_A,
                        ORG_A),
                HttpStatus.CONFLICT,
                "class.inUse");
    }

    // AC-8: two people save together
    @Test
    void add_sameClassAtTheSameMoment_oneLink() {
        together(
                () -> school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1, school.class1B2),
                () -> school.give(DIRECTOR_A1, ESTABLISHMENT_A1, TEACHER, school.class1B2, school.class1B1));

        assertThat(school.openLinks(TEACHER)).containsExactly("1B1", "1B2");
    }

    // ADR-0029: whatever comes first, nobody keeps a class without the access, or an inactive class
    @Test
    void add_whileAccessOrClassStops_noClassLeftOpen() {
        together(
                () -> school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1),
                () -> school.staff.stop(DIRECTOR_A1, TEACHER.id()));
        assertThat(school.openLinks(TEACHER)).isEmpty();

        school.staff.add(OWNER_A, TEACHER.id(), "TEACHER", ESTABLISHMENT_A1);
        together(
                () -> school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B2),
                () -> api.patch(
                        ApiCalls.classes(ESTABLISHMENT_A1, school.year1) + "/" + school.class1B2,
                        Map.of("version", 0, "active", false),
                        DIRECTOR_A1,
                        ORG_A));
        assertThat(school.openLinks(TEACHER)).isEmpty();
    }

    // AC-20: the owner of B, with ids of A, in both schools
    @Test
    void everyCall_otherOrganization_nothingReadNorChanged() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        for (UUID establishment : List.of(ESTABLISHMENT_A1, ESTABLISHMENT_B1)) {
            for (MvcTestResult result : List.of(
                    api.get(classesOf(establishment, TEACHER.id()), OWNER_B, ORG_B),
                    api.get(teachersOf(establishment, school.year1, school.class1B1), OWNER_B, ORG_B),
                    api.post(
                            classesOf(establishment, TEACHER.id()),
                            Map.of("schoolClassIds", List.of(school.class1B2)),
                            OWNER_B,
                            ORG_B),
                    api.post(
                            classesOf(establishment, TEACHER.id()) + "/" + school.class1B1 + "/remove",
                            null,
                            OWNER_B,
                            ORG_B))) {
                assertThat(result.getResponse().getStatus()).isIn(404, 409);
                assertThat(Json.body(result).toString()).doesNotContain("Amine", "1B1");
            }
        }
        assertThat(school.openLinks(TEACHER)).containsExactly("1B1");
    }

    // AC-21
    @Test
    void writes_suspendedOrganization_403() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertProblem(
                school.give(OWNER_A, ESTABLISHMENT_A1, TEACHER, school.class1B1),
                HttpStatus.FORBIDDEN,
                "organization.suspended");
        assertThat(school.get(OWNER_A, classesOf(ESTABLISHMENT_A1, TEACHER.id())))
                .hasStatus(HttpStatus.OK);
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
