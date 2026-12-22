package com.myschool.student.internal.web;

import static com.myschool.testsupport.EnrollmentTestData.TODAY;
import static com.myschool.testsupport.EnrollmentTestData.YEAR_START;
import static com.myschool.testsupport.EnrollmentTestData.enrollment;
import static com.myschool.testsupport.EnrollmentTestData.enrollments;
import static com.myschool.testsupport.EnrollmentTestData.place;
import static com.myschool.testsupport.EnrollmentTestData.with;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-103 AC-5, AC-10..AC-13, AC-17: registration, archive, restore, move, delete, class deactivation. */
@TenantIsolationTest
@RequiredArgsConstructor
class EnrollmentLifecycleIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private StudentTestData data;
    private EnrollmentTestData school;
    private UUID year;
    private UUID level1;
    private UUID level2;
    private UUID classA;
    private UUID classB;
    private UUID class2;
    private int matricules;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        data = new StudentTestData(fixture);
        school = new EnrollmentTestData(fixture);
        year = school.runningYear(ORG_A, ESTABLISHMENT_A1);
        level1 = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_1, "1B");
        level2 = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_2, "2B");
        classA = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level1, "1B1", 2);
        classB = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level1, "1B2", null);
        class2 = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level2, "2B1", 30);
    }

    private UUID student() {
        return data.student(ORG_A, data.family(ORG_A), ESTABLISHMENT_A1, "E-%03d".formatted(++matricules));
    }

    private UUID enrolled(UUID levelId, UUID classId) {
        UUID student = student();
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, year, levelId, classId, YEAR_START);
        return student;
    }

    /** The only enrollment of a student. */
    private JsonNode enrollmentOf(UUID student) {
        JsonNode content = calls.get(enrollments(student), OWNER_A, ORG_A).get("content");
        assertThat(content).hasSize(1);
        return content.get(0);
    }

    private Map<String, Object> registration(Map<String, Object> enrollment) {
        Map<String, Object> student = StudentCalls.studentInput(
                "Testeur", "Enfant " + (char) ('A' + ++matricules), "المختبر", "طفل", null, ESTABLISHMENT_A1);
        student.put("enrollment", enrollment);
        return StudentCalls.registration(StudentTestData.nextPhone(), student);
    }

    private MvcTestResult archive(UUID student, Object archivedOn) {
        return calls.api()
                .post(
                        StudentCalls.student(student) + "/archive",
                        Map.of("version", version(student), "archivedOn", archivedOn, "reason", "LEFT"),
                        DIRECTOR_A1,
                        ORG_A);
    }

    private MvcTestResult restore(UUID student) {
        return calls.api()
                .post(
                        StudentCalls.student(student) + "/restore",
                        Map.of("version", version(student)),
                        DIRECTOR_A1,
                        ORG_A);
    }

    private MvcTestResult move(UUID student, UUID establishment, Map<String, Object> enrollment) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("version", version(student));
        body.put("establishmentId", establishment);
        body.put("enrollment", enrollment);
        return calls.api().post(StudentCalls.student(student) + "/change-establishment", body, OWNER_A, ORG_A);
    }

    private long version(UUID student) {
        return calls.get(StudentCalls.student(student), OWNER_A, ORG_A)
                .get("version")
                .asLong();
    }

    // AC-5
    @Test
    void register_withClass_enrolled() {
        JsonNode created = calls.registered(registration(place(level1, classA)), SECRETARY_A1, ORG_A);

        JsonNode enrollment = enrollmentOf(StudentCalls.id(created, "studentId"));
        assertThat(enrollment
                        .get("placements")
                        .get(0)
                        .get("schoolClass")
                        .get("name")
                        .asString())
                .isEqualTo("1B1");
    }

    // AC-5: optional; an error or a warning creates nothing
    @Test
    void register_withoutOrInvalidOrFullClass() {
        assertThat(calls.register(registration(null), SECRETARY_A1, ORG_A)).hasStatus(HttpStatus.CREATED);
        assertThat(StudentCalls.errors(calls.register(registration(place(level1, class2)), SECRETARY_A1, ORG_A)))
                .containsExactly("student.enrollment.schoolClassId:enrollment.classInvalid");
        assertThat(StudentCalls.errors(
                        calls.register(registration(place(UUID.randomUUID(), null)), SECRETARY_A1, ORG_A)))
                .containsExactly("student.enrollment.offeredLevelId:enrollment.levelInvalid");
        enrolled(level1, classA);
        enrolled(level1, classA);
        long students = school.count("SELECT count(*) FROM student");
        Map<String, Object> body = registration(place(level1, classA));

        assertProblem(calls.register(body, SECRETARY_A1, ORG_A), HttpStatus.CONFLICT, "class.overCapacity");
        assertThat(school.count("SELECT count(*) FROM student")).isEqualTo(students);
        assertThat(calls.register(with(body, "confirmOverCapacity", true), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC-5: a brother or sister
    @Test
    void addSibling_withClass_enrolled() {
        UUID family = data.family(ORG_A);
        Map<String, Object> sibling =
                StudentCalls.studentInput("Testeur", "Cadet", "المختبر", "طفل", null, ESTABLISHMENT_A1);
        sibling.put("enrollment", place(level2, class2));

        MvcTestResult result = calls.api()
                .post(StudentCalls.family(family) + "/students", Map.of("student", sibling), SECRETARY_A1, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        assertThat(calls.get(StudentCalls.family(family), OWNER_A, ORG_A)
                        .get("children")
                        .get(0)
                        .get("currentEnrollment")
                        .get("schoolClass")
                        .get("name")
                        .asString())
                .isEqualTo("2B1");
    }

    // AC-10
    @Test
    void archive_endsRunningYear_cancelsNext() {
        UUID student = enrolled(level1, classA);
        UUID next = school.nextYear(ORG_A, ESTABLISHMENT_A1);
        UUID nextLevel = school.level(ORG_A, ESTABLISHMENT_A1, next, CatalogIds.PRIMARY_2, "2B");
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, next, nextLevel, null, TODAY.plusDays(250));

        assertThat(archive(student, TODAY.minusDays(5))).hasStatus(HttpStatus.OK);

        JsonNode enrollment = enrollmentOf(student);
        assertThat(enrollment.get("endedOn").asString())
                .isEqualTo(TODAY.minusDays(5).toString());
        assertThat(enrollment.get("endReason").asString()).isEqualTo("ARCHIVED");
        assertThat(enrollment.get("placements").get(0).get("toDate").asString())
                .isEqualTo(TODAY.minusDays(5).toString());
        assertThat(fixture.auditRows("enrollment.ended")).hasSize(1);
        assertThat(fixture.auditRows("enrollment.cancelled")).hasSize(1);
    }

    // AC-10: archived before the last change of class -> that placement keeps one day
    @Test
    void archive_beforeLastPlacement_endsThatDay() {
        UUID student = student();
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, year, level1, classA, TODAY.minusDays(3));

        assertThat(archive(student, TODAY.minusDays(20))).hasStatus(HttpStatus.OK);

        assertThat(enrollmentOf(student).get("endedOn").asString())
                .isEqualTo(TODAY.minusDays(3).toString());
    }

    // AC-11
    @Test
    void restore_sameYear_backInClass() {
        UUID student = enrolled(level1, classA);
        archive(student, TODAY.minusDays(5));

        assertThat(restore(student)).hasStatus(HttpStatus.OK);

        JsonNode enrollment = enrollmentOf(student);
        assertThat(enrollment.get("endedOn").isNull()).isTrue();
        assertThat(enrollment.get("placements")).hasSize(2);
        assertThat(enrollment
                        .get("placements")
                        .get(0)
                        .get("schoolClass")
                        .get("name")
                        .asString())
                .isEqualTo("1B1");
        assertThat(enrollment.get("placements").get(0).get("fromDate").asString())
                .isEqualTo(TODAY.toString());
        assertThat(fixture.auditRows("enrollment.reopened")).hasSize(1);
    }

    // AC-11: archived and restored the same day -> as before; class deactivated meanwhile -> without class
    @Test
    void restore_sameDayAndInactiveClass() {
        UUID student = enrolled(level1, classA);
        archive(student, TODAY);
        assertThat(restore(student)).hasStatus(HttpStatus.OK);
        assertThat(enrollmentOf(student).get("placements")).hasSize(1);

        archive(student, TODAY.minusDays(1));
        school.update("UPDATE school_class SET active = false WHERE id = ?", classA);
        assertThat(restore(student)).hasStatus(HttpStatus.OK);
        JsonNode last = enrollmentOf(student).get("placements").get(0);
        assertThat(last.get("schoolClass").isNull()).isTrue();
        assertThat(last.get("level").get("shortCode").asString()).isEqualTo("1B");
    }

    // AC-12: ended in the old establishment, enrolled in the new one, past years stay
    @Test
    void move_endsOldEnrollment_andEnrolls() {
        UUID student = enrolled(level1, classA);
        UUID past = school.pastYear(ORG_A, ESTABLISHMENT_A1);
        UUID pastLevel = school.level(ORG_A, ESTABLISHMENT_A1, past, CatalogIds.PRIMARY_1, "1B");
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, past, pastLevel, null, TODAY.minusDays(450));
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID level7 = school.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PREPARATORY_7, "7B");
        UUID class7 = school.schoolClass(ORG_A, ESTABLISHMENT_A2, year2, level7, "7B1", 30);

        assertThat(StudentCalls.errors(move(student, ESTABLISHMENT_A2, place(level1, classA))))
                .containsExactly("enrollment.offeredLevelId:enrollment.levelInvalid");
        assertThat(move(student, ESTABLISHMENT_A2, place(level7, class7))).hasStatus(HttpStatus.OK);

        JsonNode content = calls.get(enrollments(student), OWNER_A, ORG_A).get("content");
        assertThat(content).hasSize(3);
        assertThat(content.toString()).contains("ESTABLISHMENT_CHANGED");
        assertThat(school.count(
                        "SELECT count(*) FROM enrollment WHERE establishment_id = ? AND academic_year_id = ? AND"
                                + " ended_on = ?",
                        ESTABLISHMENT_A1,
                        year,
                        TODAY.minusDays(1)))
                .isEqualTo(1);
        assertThat(calls.get(StudentCalls.student(student), OWNER_A, ORG_A)
                        .get("currentEnrollment")
                        .get("schoolClass")
                        .get("name")
                        .asString())
                .isEqualTo("7B1");

        // and back, the same day: the first enrollment goes on, the one of today is removed
        assertThat(move(student, ESTABLISHMENT_A1, place(level1, classA))).hasStatus(HttpStatus.OK);
        assertThat(school.count("SELECT count(*) FROM enrollment")).isEqualTo(2);
        assertThat(school.count("SELECT count(*) FROM enrollment_placement WHERE to_date IS NULL"))
                .isEqualTo(2);
    }

    // AC-13
    @Test
    void delete_enrolledStudent_409_thenAfterCancel_204() {
        UUID student = enrolled(level1, classA);
        String uri = StudentCalls.student(student) + "?version=0";

        assertProblem(calls.api().delete(uri, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "student.inUse");
        UUID enrollment = StudentCalls.id(enrollmentOf(student), "id");
        assertThat(calls.api().delete(enrollment(student, enrollment) + "?version=0", DIRECTOR_A1, ORG_A))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(calls.api().delete(uri, DIRECTOR_A1, ORG_A)).hasStatus(HttpStatus.OK);
    }

    // AC-17
    @Test
    void deactivate_classOrLevelWithStudents_409() {
        UUID student = enrolled(level1, classA);
        String classUri = ApiCalls.classes(ESTABLISHMENT_A1, year) + "/" + classA;
        String levelUri = ApiCalls.offeredLevels(ESTABLISHMENT_A1, year) + "/" + level1;
        Map<String, Object> off = Map.of("version", 0, "active", false);

        MvcTestResult refused = calls.api().patch(classUri, off, DIRECTOR_A1, ORG_A);
        assertProblem(refused, HttpStatus.CONFLICT, "class.hasStudents");
        assertThat(Json.body(refused).get("studentCount").asInt()).isEqualTo(1);
        assertProblem(calls.api().patch(levelUri, off, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "class.hasStudents");
        assertThat(school.count("SELECT count(*) FROM school_class WHERE NOT active"))
                .isZero();
        // rename stays possible
        assertThat(calls.api().patch(classUri, Map.of("version", 0, "name", "1B7"), DIRECTOR_A1, ORG_A))
                .hasStatus(HttpStatus.OK);

        archive(student, TODAY);
        assertThat(calls.api().patch(levelUri, off, DIRECTOR_A1, ORG_A)).hasStatus(HttpStatus.OK);
        // a past enrollment still refuses the deletion
        assertThat(calls.api().delete(classUri + "?version=2", DIRECTOR_A1, ORG_A))
                .hasStatus(HttpStatus.CONFLICT);
        assertThat(school.count("SELECT count(*) FROM school_class WHERE id = ?", classA))
                .isEqualTo(1);
    }
}
