package com.myschool.student.internal.web;

import static com.myschool.testsupport.EnrollmentTestData.TODAY;
import static com.myschool.testsupport.EnrollmentTestData.YEAR_START;
import static com.myschool.testsupport.EnrollmentTestData.classStudents;
import static com.myschool.testsupport.EnrollmentTestData.enrollments;
import static com.myschool.testsupport.EnrollmentTestData.overview;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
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
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-103 AC-7, AC-14, AC-16, AC-18, AC-22: classes of a year, adding several students, list filters. */
@TenantIsolationTest
@RequiredArgsConstructor
class ClassOverviewIT {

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

    private MvcTestResult add(UUID classId, Object... students) {
        return calls.api()
                .post(
                        classStudents(ESTABLISHMENT_A1, year, classId),
                        Map.of("studentIds", List.of(students)),
                        SECRETARY_A1,
                        ORG_A);
    }

    private List<UUID> list(String query) {
        JsonNode page = calls.get(StudentCalls.STUDENTS + query, OWNER_A, ORG_A);
        List<UUID> ids = new ArrayList<>();
        page.get("content").forEach(item -> ids.add(StudentCalls.id(item, "id")));
        return ids;
    }

    // AC-7, AC-14: active students only
    @Test
    void overview_counts() {
        UUID girl = enrolled(level1, classA);
        UUID boy = enrolled(level1, classA);
        enrolled(level1, null);
        UUID gone = enrolled(level1, classA);
        school.update("UPDATE student SET gender = 'FEMALE' WHERE id = ?", girl);
        school.update("UPDATE student SET gender = 'MALE' WHERE id = ?", boy);
        calls.api()
                .post(
                        StudentCalls.student(gone) + "/archive",
                        Map.of("version", 0, "archivedOn", TODAY, "reason", "LEFT"),
                        OWNER_A,
                        ORG_A);

        JsonNode overview = calls.get(overview(ESTABLISHMENT_A1, year), ACCOUNTANT_A1, ORG_A);

        assertThat(overview.get("open").asBoolean()).isTrue();
        assertThat(overview.get("levels")).hasSize(2);
        JsonNode first = null;
        for (JsonNode level : overview.get("levels")) {
            if (level.get("level").get("shortCode").asString().equals("1B")) {
                first = level;
            }
        }
        assertThat(first).isNotNull();
        assertThat(first.get("withoutClassCount").asInt()).isEqualTo(1);
        JsonNode oneB1 = first.get("classes").get(0);
        assertThat(oneB1.get("name").asString()).isEqualTo("1B1");
        assertThat(oneB1.get("studentCount").asInt()).isEqualTo(2);
        assertThat(oneB1.get("girlCount").asInt()).isEqualTo(1);
        assertThat(oneB1.get("boyCount").asInt()).isEqualTo(1);
        assertThat(oneB1.get("capacity").asInt()).isEqualTo(2);
        assertThat(first.get("classes").get(1).get("studentCount").asInt()).isZero();
    }

    @Test
    void overview_yearOfOtherEstablishment_404() {
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);

        assertProblem(
                calls.api().get(overview(ESTABLISHMENT_A1, year2), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "academicYear.notFound");
    }

    // AC-16: students of the level without a class, and not enrolled ones
    @Test
    void add_severalStudents() {
        UUID withoutClass = enrolled(level1, null);
        UUID notEnrolled = student();

        MvcTestResult result = add(classB, withoutClass, notEnrolled);

        assertThat(result).hasStatus(HttpStatus.OK);
        assertThat(Json.body(result).get("studentCount").asInt()).isEqualTo(2);
        assertThat(enrollmentOf(withoutClass).get("placements")).hasSize(2);
        assertThat(enrollmentOf(notEnrolled).get("placements")).hasSize(1);
        assertThat(fixture.auditRows("enrollment.placementChanged")).hasSize(1);
        assertThat(fixture.auditRows("enrollment.created")).hasSize(1);
    }

    // AC-16: all or none
    @Test
    void add_oneNotCandidate_noneAdded() {
        UUID candidate = student();
        UUID inClass = enrolled(level1, classA);
        UUID otherLevel = enrolled(level2, null);
        UUID elsewhere = data.student(ORG_A, data.family(ORG_A), ESTABLISHMENT_A2, "X-1");

        MvcTestResult result = add(classB, candidate, inClass, otherLevel, elsewhere);

        assertThat(StudentCalls.errors(result))
                .containsExactly(
                        "studentIds[1]:enrollment.notCandidate",
                        "studentIds[2]:enrollment.notCandidate",
                        "studentIds[3]:enrollment.notCandidate");
        assertThat(calls.get(enrollments(candidate), OWNER_A, ORG_A).get("content"))
                .isEmpty();
    }

    // AC-6 with several students
    @Test
    void add_overCapacity_warned() {
        MvcTestResult result = add(classA, student(), student(), student());

        assertProblem(result, HttpStatus.CONFLICT, "class.overCapacity");
        assertThat(Json.body(result).get("studentsAfter").asInt()).isEqualTo(3);
        assertProblem(add(UUID.randomUUID(), student()), HttpStatus.NOT_FOUND, "class.notFound");
    }

    // AC-18: filters, and the number of students without a class
    @Test
    void list_filters() {
        UUID inA = enrolled(level1, classA);
        UUID without = enrolled(level1, null);
        UUID in2 = enrolled(level2, class2);
        UUID none = student();

        school.update("UPDATE student SET gender = 'FEMALE' WHERE id = ?", inA);

        assertThat(list("?schoolClass=" + classA)).containsExactly(inA);
        assertThat(calls.get(StudentCalls.STUDENTS + "?schoolClass=" + classA, OWNER_A, ORG_A)
                        .get("content")
                        .get(0)
                        .get("gender")
                        .asString())
                .isEqualTo("FEMALE");
        assertThat(list("?catalogLevel=" + CatalogIds.PRIMARY_1)).containsExactlyInAnyOrder(inA, without);
        assertThat(list("?catalogLevel=" + CatalogIds.PRIMARY_1 + "&enrollment=WITHOUT_CLASS"))
                .containsExactly(without);
        assertThat(list("?catalogLevel=" + CatalogIds.SECONDARY_2)).isEmpty();
        assertThat(list("?offeredLevel=" + level1 + "&enrollment=WITHOUT_CLASS"))
                .containsExactly(without);
        assertThat(list("?offeredLevel=" + UUID.randomUUID())).isEmpty();
        assertThat(list("?enrollment=NOT_ENROLLED")).containsExactly(none);
        assertThat(list("?enrollment=NOT_ENROLLED&academicYear=" + year)).containsExactly(none);
        assertThat(list("?enrollment=NOT_ENROLLED&academicYear=" + UUID.randomUUID()))
                .hasSize(4);
        JsonNode page = calls.get(StudentCalls.STUDENTS, SECRETARY_A1, ORG_A);
        assertThat(page.get("counts").get("withoutClass").asInt()).isEqualTo(1);
        page.get("content").forEach(item -> {
            if (StudentCalls.id(item, "id").equals(in2)) {
                assertThat(item.get("currentEnrollment")
                                .get("schoolClass")
                                .get("name")
                                .asString())
                        .isEqualTo("2B1");
            }
            if (StudentCalls.id(item, "id").equals(none)) {
                assertThat(item.get("currentEnrollment").isNull()).isTrue();
            }
        });
    }

    // AC-22: a sibling in an establishment outside the reader's scope shows no class
    @Test
    void sibling_outOfScope_noClass() {
        UUID family = data.family(ORG_A);
        UUID child = data.student(ORG_A, family, ESTABLISHMENT_A1, "S-1");
        UUID sibling = data.student(ORG_A, family, ESTABLISHMENT_A2, "S-2");
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID level7 = school.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PREPARATORY_7, "7B");
        school.enrolled(ORG_A, sibling, ESTABLISHMENT_A2, year2, level7, null, TODAY.minusDays(9));

        assertThat(calls.api().get(StudentCalls.student(child), DIRECTOR_A1, ORG_A))
                .bodyText()
                .doesNotContain("7B");
        assertThat(calls.api().get(StudentCalls.student(child), OWNER_A, ORG_A))
                .bodyText()
                .contains("7B");
        JsonNode families = calls.get(StudentCalls.FAMILIES, OWNER_A, ORG_A);
        assertThat(families.get("content").get(0).get("activeStudents").toString())
                .contains("7B");
    }
}
