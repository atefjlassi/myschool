package com.myschool.student.internal.web;

import static com.myschool.testsupport.EnrollmentTestData.TODAY;
import static com.myschool.testsupport.EnrollmentTestData.YEAR_START;
import static com.myschool.testsupport.EnrollmentTestData.enrollment;
import static com.myschool.testsupport.EnrollmentTestData.enrollments;
import static com.myschool.testsupport.EnrollmentTestData.place;
import static com.myschool.testsupport.EnrollmentTestData.placements;
import static com.myschool.testsupport.EnrollmentTestData.with;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-103 AC-1..AC-4, AC-6, AC-8, AC-9, AC-24: enroll, change the class, cancel. */
@TenantIsolationTest
@RequiredArgsConstructor
class EnrollmentIT {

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

    private Map<String, Object> enroll(UUID levelId, UUID classId) {
        return with(place(levelId, classId), "academicYearId", year);
    }

    private MvcTestResult post(UUID student, Map<String, Object> body) {
        return calls.api().post(enrollments(student), body, SECRETARY_A1, ORG_A);
    }

    private MvcTestResult change(UUID student, Map<String, Object> body) {
        JsonNode enrollment = enrollmentOf(student);
        return calls.api()
                .post(
                        placements(student, StudentCalls.id(enrollment, "id")),
                        with(body, "version", enrollment.get("version").asLong()),
                        SECRETARY_A1,
                        ORG_A);
    }

    // AC-1: level only, then the reads
    @Test
    void enroll_levelOnly_created() {
        UUID student = student();
        assertThat(calls.get(enrollments(student), SECRETARY_A1, ORG_A)
                        .get("canEnroll")
                        .asBoolean())
                .isTrue();

        MvcTestResult result = post(student, enroll(level1, null));

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        assertThat(result.getResponse().getHeader("Location"))
                .endsWith(enrollment(student, StudentCalls.id(body, "id")));
        assertThat(body.get("placements")).hasSize(1);
        JsonNode placement = body.get("placements").get(0);
        assertThat(placement.get("level").get("shortCode").asString()).isEqualTo("1B");
        assertThat(placement.get("schoolClass").isNull()).isTrue();
        assertThat(placement.get("fromDate").asString()).isEqualTo(TODAY.toString());
        assertThat(body.get("allowedActions").toString()).isEqualTo("[\"CHANGE_CLASS\",\"CANCEL\"]");
        assertThat(calls.get(enrollments(student), SECRETARY_A1, ORG_A)
                        .get("canEnroll")
                        .asBoolean())
                .isFalse();
        JsonNode current =
                calls.get(StudentCalls.student(student), SECRETARY_A1, ORG_A).get("currentEnrollment");
        assertThat(current.get("level").get("shortCode").asString()).isEqualTo("1B");
        assertThat(fixture.auditRows("enrollment.created"))
                .singleElement()
                .satisfies(row -> assertThat(row.get("target_id").toString()).isEqualTo(student.toString()));
    }

    // AC-18: the accountant reads, and is offered nothing
    @Test
    void list_accountant_noActions() {
        UUID student = enrolled(level1, classA);

        JsonNode body = calls.get(enrollments(student), ACCOUNTANT_A1, ORG_A);

        assertThat(body.get("canEnroll").asBoolean()).isFalse();
        assertThat(body.get("content").get(0).get("allowedActions")).isEmpty();
        assertProblem(
                calls.api().post(enrollments(student), enroll(level1, null), ACCOUNTANT_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-2: level of the year, class of the level, both active
    @Test
    void enroll_invalidLevelOrClass_400() {
        UUID student = student();
        UUID past = school.pastYear(ORG_A, ESTABLISHMENT_A1);
        UUID pastLevel = school.level(ORG_A, ESTABLISHMENT_A1, past, CatalogIds.PRIMARY_1, "1B");
        UUID closed = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level1, "1B9", null);
        school.update("UPDATE school_class SET active = false WHERE id = ?", closed);

        assertThat(StudentCalls.errors(post(student, enroll(pastLevel, null))))
                .containsExactly("offeredLevelId:enrollment.levelInvalid");
        assertThat(StudentCalls.errors(post(student, enroll(level1, class2))))
                .containsExactly("schoolClassId:enrollment.classInvalid");
        assertThat(StudentCalls.errors(post(student, enroll(level1, closed))))
                .containsExactly("schoolClassId:enrollment.classInvalid");
        assertProblem(
                post(student, with(place(pastLevel, null), "academicYearId", past)),
                HttpStatus.CONFLICT,
                "academicYear.closed");
        assertThat(school.count("SELECT count(*) FROM enrollment")).isZero();
    }

    // AC-3
    @Test
    void enroll_twice_409() {
        UUID student = enrolled(level1, classA);

        assertProblem(post(student, enroll(level2, null)), HttpStatus.CONFLICT, "enrollment.alreadyEnrolled");
    }

    // AC-3: two users at the same time -> one enrollment
    @Test
    void enroll_concurrently_oneWins() throws Exception {
        UUID student = student();

        List<Integer> statuses =
                together(() -> post(student, enroll(level1, classB)), () -> post(student, enroll(level2, class2)));

        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(school.count("SELECT count(*) FROM enrollment")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM enrollment_placement")).isEqualTo(1);
    }

    // AC-6: the last place, two users at the same time -> the second is warned
    @Test
    void enroll_lastPlaceConcurrently_oneWarned() throws Exception {
        enrolled(level1, classA);
        UUID first = student();
        UUID second = student();

        List<Integer> statuses =
                together(() -> post(first, enroll(level1, classA)), () -> post(second, enroll(level1, classA)));

        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
    }

    @SafeVarargs
    private List<Integer> together(Callable<MvcTestResult>... calls) throws Exception {
        CyclicBarrier start = new CyclicBarrier(calls.length);
        try (ExecutorService pool = Executors.newFixedThreadPool(calls.length)) {
            List<Future<Integer>> results = Stream.of(calls)
                    .map(call -> pool.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        return call.call().getResponse().getStatus();
                    }))
                    .toList();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> result : results) {
                statuses.add(result.get(30, TimeUnit.SECONDS));
            }
            return statuses;
        }
    }

    // AC-4: from the first day of the year to today
    @Test
    void enroll_dates() {
        UUID student = student();

        assertThat(StudentCalls.errors(post(student, with(enroll(level1, null), "fromDate", YEAR_START.minusDays(1)))))
                .containsExactly("fromDate:enrollment.dateInvalid");
        assertThat(StudentCalls.errors(post(student, with(enroll(level1, null), "fromDate", TODAY.plusDays(1)))))
                .containsExactly("fromDate:enrollment.dateInvalid");
        assertThat(post(student, with(enroll(level1, null), "fromDate", YEAR_START)))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC-4: a year not started yet -> from its first day
    @Test
    void enroll_nextYear_fromFirstDay() {
        UUID student = enrolled(level1, classA);
        UUID next = school.nextYear(ORG_A, ESTABLISHMENT_A1);
        UUID nextLevel = school.level(ORG_A, ESTABLISHMENT_A1, next, CatalogIds.PRIMARY_2, "2B");

        MvcTestResult result = post(student, with(place(nextLevel, null), "academicYearId", next));

        assertThat(result).hasStatus(HttpStatus.CREATED);
        assertThat(Json.body(result).get("placements").get(0).get("fromDate").asString())
                .isEqualTo(TODAY.plusDays(250).toString());
        // the student's current class stays the one of the running year
        assertThat(calls.get(StudentCalls.student(student), OWNER_A, ORG_A)
                        .get("currentEnrollment")
                        .get("schoolClass")
                        .get("name")
                        .asString())
                .isEqualTo("1B1");
    }

    // AC-6: warned, then confirmed
    @Test
    void enroll_overCapacity_warnedThenConfirmed() {
        enrolled(level1, classA);
        enrolled(level1, classA);
        UUID student = student();

        MvcTestResult warned = post(student, enroll(level1, classA));

        assertProblem(warned, HttpStatus.CONFLICT, "class.overCapacity");
        assertThat(Json.body(warned).get("capacity").asInt()).isEqualTo(2);
        assertThat(Json.body(warned).get("studentsAfter").asInt()).isEqualTo(3);
        assertThat(post(student, with(enroll(level1, classA), "confirmOverCapacity", true)))
                .hasStatus(HttpStatus.CREATED);
    }

    @Test
    void enroll_archivedStudent_409() {
        UUID student = data.student(ORG_A, data.family(ORG_A), ESTABLISHMENT_A1, "E-ARC", "ARCHIVED");

        assertProblem(post(student, enroll(level1, null)), HttpStatus.CONFLICT, "student.invalidStatus");
        assertThat(calls.get(enrollments(student), OWNER_A, ORG_A)
                        .get("canEnroll")
                        .asBoolean())
                .isFalse();
    }

    // AC-8: the old placement ends the day before
    @Test
    void change_withDate_keepsHistory() {
        UUID student = enrolled(level1, classA);

        MvcTestResult result = change(student, with(place(level2, class2), "fromDate", TODAY.minusDays(10)));

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode placements = Json.body(result).get("placements");
        assertThat(placements).hasSize(2);
        assertThat(placements.get(0).get("schoolClass").get("name").asString()).isEqualTo("2B1");
        assertThat(placements.get(0).get("toDate").isNull()).isTrue();
        assertThat(placements.get(1).get("schoolClass").get("name").asString()).isEqualTo("1B1");
        assertThat(placements.get(1).get("toDate").asString())
                .isEqualTo(TODAY.minusDays(11).toString());
        assertThat(Json.body(result).get("version").asLong()).isEqualTo(1);
        assertThat(StudentCalls.errors(change(student, with(place(level1, classB), "fromDate", TODAY.minusDays(20)))))
                .containsExactly("fromDate:enrollment.dateInvalid");
    }

    // AC-8: changed twice the same day -> one placement; back to the first class -> no second period
    @Test
    void change_sameDay_replacedThenUndone() {
        UUID student = enrolled(level1, classA);

        assertThat(change(student, place(level1, classB))).hasStatus(HttpStatus.OK);
        assertThat(change(student, place(level2, class2))).hasStatus(HttpStatus.OK);
        assertThat(enrollmentOf(student).get("placements")).hasSize(2);

        assertThat(change(student, place(level1, classA))).hasStatus(HttpStatus.OK);
        JsonNode placements = enrollmentOf(student).get("placements");
        assertThat(placements).hasSize(1);
        assertThat(placements.get(0).get("toDate").isNull()).isTrue();
        assertThat(placements.get(0).get("fromDate").asString()).isEqualTo(YEAR_START.toString());
    }

    @Test
    void change_sameClassOrOldVersion_refused() {
        UUID student = enrolled(level1, classA);
        UUID enrollment = StudentCalls.id(enrollmentOf(student), "id");

        assertThat(StudentCalls.errors(change(student, place(level1, classA))))
                .containsExactly("schoolClassId:validation.invalid");
        assertProblem(
                calls.api()
                        .post(
                                placements(student, enrollment),
                                with(place(level1, classB), "version", 7),
                                SECRETARY_A1,
                                ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertProblem(
                calls.api()
                        .post(
                                placements(student(), enrollment),
                                with(place(level1, classB), "version", 0),
                                SECRETARY_A1,
                                ORG_A),
                HttpStatus.NOT_FOUND,
                "enrollment.notFound");
    }

    // AC-9
    @Test
    void cancel_removesEnrollment() {
        UUID student = enrolled(level1, classA);
        UUID enrollment = StudentCalls.id(enrollmentOf(student), "id");

        assertProblem(
                calls.api().delete(enrollment(student, enrollment) + "?version=4", SECRETARY_A1, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertThat(calls.api().delete(enrollment(student, enrollment) + "?version=0", SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.NO_CONTENT);

        assertThat(calls.get(enrollments(student), OWNER_A, ORG_A).get("content"))
                .isEmpty();
        assertThat(school.count("SELECT count(*) FROM enrollment_placement")).isZero();
        assertThat(fixture.auditRows("enrollment.cancelled")).anyMatch(row -> "ok".equals(row.get("outcome")));
    }

    // AC-9: refused once another table depends on it
    @Test
    void cancel_referenced_409() {
        UUID student = enrolled(level1, classA);
        UUID enrollment = StudentCalls.id(enrollmentOf(student), "id");
        school.update("CREATE TABLE test_enrollment_reference (tenant_id uuid, academic_year_id uuid, enrollment_id"
                + " uuid, FOREIGN KEY (tenant_id, academic_year_id, enrollment_id)"
                + " REFERENCES enrollment (tenant_id, academic_year_id, id))");
        try {
            school.update("INSERT INTO test_enrollment_reference VALUES (?, ?, ?)", ORG_A, year, enrollment);

            assertProblem(
                    calls.api().delete(enrollment(student, enrollment) + "?version=0", SECRETARY_A1, ORG_A),
                    HttpStatus.CONFLICT,
                    "enrollment.inUse");
        } finally {
            school.update("DROP TABLE test_enrollment_reference");
        }
    }

    // a past year is a fact
    @Test
    void pastYear_readOnly() {
        UUID student = student();
        UUID past = school.pastYear(ORG_A, ESTABLISHMENT_A1);
        UUID pastLevel = school.level(ORG_A, ESTABLISHMENT_A1, past, CatalogIds.PRIMARY_1, "1B");
        UUID enrollment =
                school.enrolled(ORG_A, student, ESTABLISHMENT_A1, past, pastLevel, null, TODAY.minusDays(450));

        assertThat(enrollmentOf(student).get("allowedActions")).isEmpty();
        assertProblem(
                calls.api().delete(enrollment(student, enrollment) + "?version=0", OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.closed");
        assertThat(calls.get(StudentCalls.student(student), OWNER_A, ORG_A)
                        .get("currentEnrollment")
                        .isNull())
                .isTrue();
    }
}
