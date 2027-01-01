package com.myschool.teaching.internal.web;

import static com.myschool.testsupport.EnrollmentTestData.TODAY;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TeachingSchool.MY_CLASSES;
import static com.myschool.testsupport.TeachingSchool.TEACHER;
import static com.myschool.testsupport.TeachingSchool.texts;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.student.PersonNames;
import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TeachingSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-111 AC-12 to AC-15, AC-19 to AC-21: what a teacher sees, and what they never see. */
@TenantIsolationTest
@RequiredArgsConstructor
@ExtendWith(OutputCaptureExtension.class)
class MyClassesIT {

    private static final PersonNames LINA = new PersonNames("Dridix", "Linax", "الدريدي", "لينا");
    private static final PersonNames SALIM = new PersonNames(null, null, "الورغي", "سليم");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private TeachingSchool school;

    @BeforeEach
    void setUp() {
        school = new TeachingSchool(fixture, mvc);
    }

    private UUID pupilOf1B1(PersonNames names, String gender) {
        return school.pupil(names, gender, ESTABLISHMENT_A1, school.year1, school.level1, school.class1B1);
    }

    // AC-12: the classes given, with the active pupils
    @Test
    void myClasses_ownClassesOnlyWithCounts() {
        pupilOf1B1(LINA, "FEMALE");
        school.structure.update(
                "UPDATE student SET status = 'ARCHIVED', archived_on = ?, archive_reason = 'LEFT'" + " WHERE id = ?",
                TODAY,
                pupilOf1B1(SALIM, "MALE"));
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B2);

        assertThat(school.myClasses(TEACHER)).containsExactly("Alpha Primaire: 1B1 (1)", "Alpha Primaire: 1B2 (0)");
        assertThat(Json.body(school.get(TEACHER, MY_CLASSES))
                        .get("severalSchools")
                        .asBoolean())
                .isFalse();
        assertThat(fixture.auditRows("teacherClass.viewed")).isEmpty();
    }

    // AC-12: two schools; no class at all; a TEACHER access without a school opens nothing
    @Test
    void myClasses_twoSchoolsOrNone() {
        assertThat(school.myClasses(TEACHER)).isEmpty();
        assertThat(school.myClasses(TEACHER_A)).isEmpty();
        school.has(TEACHER_A, ESTABLISHMENT_A1, school.year1, school.class1B1);
        assertThat(school.myClasses(TEACHER_A)).isEmpty();
        assertProblem(school.myClass(TEACHER_A, school.class1B1), HttpStatus.NOT_FOUND, "class.notFound");

        school.staff.add(OWNER_A, TEACHER.id(), "TEACHER", ESTABLISHMENT_A2);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(TEACHER, ESTABLISHMENT_A2, school.year2, school.class7B1);
        assertThat(school.myClasses(TEACHER)).containsExactly("Alpha Primaire: 1B1 (0)", "Alpha Collège: 7B1 (0)");
        assertThat(Json.body(school.get(TEACHER, MY_CLASSES))
                        .get("severalSchools")
                        .asBoolean())
                .isTrue();
    }

    // AC-13: exactly these fields, whatever the file of the student holds
    @Test
    void myClass_pupils_onlyAllowedFields() {
        pupilOf1B1(LINA, "FEMALE");
        pupilOf1B1(SALIM, null);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);

        MvcTestResult result = school.myClass(TEACHER, school.class1B1);

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        assertThat(body.propertyNames())
                .containsExactlyInAnyOrder(
                        "schoolClassId",
                        "name",
                        "level",
                        "establishment",
                        "academicYearLabel",
                        // F-201: names of subjects only
                        "subjects",
                        "pupils");
        assertThat(body.get("pupils")).hasSize(2).allSatisfy(pupil -> {
            assertThat(List.of("names", "matricule", "gender")).containsAll(pupil.propertyNames());
            assertThat(List.of("lastNameFr", "firstNameFr", "lastNameAr", "firstNameAr"))
                    .containsAll(pupil.get("names").propertyNames());
        });
        assertThat(texts(body.get("pupils"), "matricule")).containsExactlyInAnyOrder("P-001", "P-002");
        assertThat(body.toString()).contains("Linax", "لينا", "سليم", "FEMALE").doesNotContain("2016-03-14", "+216");
    }

    // AC-19: one event per opening, ids only, nothing in the logs; a refusal writes nothing
    @Test
    void myClass_eachOpening_auditedWithoutPersonalData(CapturedOutput output) {
        pupilOf1B1(LINA, "FEMALE");
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);

        school.myClass(TEACHER, school.class1B1);
        school.myClass(TEACHER, school.class1B1);
        school.myClass(TEACHER, school.class1B2);

        assertThat(fixture.auditRows("teacherClass.viewed")).hasSize(2).allSatisfy(row -> {
            assertThat(row)
                    .containsEntry("actor_user_id", TEACHER.id())
                    .containsEntry("target_type", "SCHOOL_CLASS")
                    .containsEntry("target_id", school.class1B1);
            assertThat(row.toString()).doesNotContain("Dridix", "P-001", TEACHER.email());
        });
        assertThat(output.getAll()).doesNotContain("Dridix", "Linax", "الدريدي", "P-001", TEACHER.email());
    }

    // AC-14, AC-15: not theirs, no longer theirs, inactive, of another year or organization
    @Test
    void myClass_notTheirsNow_404() {
        UUID next = school.structure.nextYear(ORG_A, ESTABLISHMENT_A1);
        UUID level = school.structure.level(ORG_A, ESTABLISHMENT_A1, next, CatalogIds.PRIMARY_1, "1B");
        UUID nextClass = school.structure.schoolClass(ORG_A, ESTABLISHMENT_A1, next, level, "1B1", null);
        school.has(TEACHER, ESTABLISHMENT_A1, next, nextClass);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class2B1);
        school.structure.update("UPDATE school_class SET active = false WHERE id = ?", school.class2B1);
        assertThat(school.myClass(TEACHER, school.class1B1)).hasStatus(HttpStatus.OK);
        school.take(DIRECTOR_A1, ESTABLISHMENT_A1, TEACHER, school.class1B1);

        for (UUID id : List.of(
                school.class1B1, school.class1B2, school.class2B1, school.class7B1, nextClass, UUID.randomUUID())) {
            assertProblem(school.myClass(TEACHER, id), HttpStatus.NOT_FOUND, "class.notFound");
        }
        assertThat(school.myClasses(TEACHER)).isEmpty();
    }

    // AC-17: also for a person who is signed in
    @Test
    void myClass_afterStop_refusedOnTheNextRequest() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        assertThat(school.myClass(TEACHER, school.class1B1)).hasStatus(HttpStatus.OK);

        school.staff.stop(OWNER_A, TEACHER.id());

        assertThat(school.myClass(TEACHER, school.class1B1)).hasStatus(HttpStatus.FORBIDDEN);
        school.staff.add(OWNER_A, TEACHER.id(), "TEACHER", ESTABLISHMENT_A1);
        assertProblem(school.myClass(TEACHER, school.class1B1), HttpStatus.NOT_FOUND, "class.notFound");
    }

    // AC-15: a pupil who changes class
    @Test
    void myClass_pupilMoves_goneFromTheNextRequest() {
        UUID student = pupilOf1B1(LINA, "FEMALE");
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        assertThat(Json.body(school.myClass(TEACHER, school.class1B1)).get("pupils"))
                .hasSize(1);

        school.structure.update(
                "UPDATE enrollment_placement SET school_class_id = ? WHERE enrollment_id ="
                        + " (SELECT id FROM enrollment WHERE student_id = ?)",
                school.class1B2,
                student);

        assertThat(Json.body(school.myClass(TEACHER, school.class1B1)).get("pupils"))
                .isEmpty();
    }

    // AC-14: the office role opens the pages of its school, the TEACHER role only "Mes classes" of the other
    @Test
    void twoRoles_secretaryOf1WhoTeachesIn2_eachRoleInItsSchool() {
        TestUser both = StaffSchool.person("karim", "Karim J.");
        school.staff.create(both);
        school.staff.access(ORG_A, both, "SECRETARY", ESTABLISHMENT_A1);
        school.staff.access(ORG_A, both, "TEACHER", ESTABLISHMENT_A2);
        UUID in1 = pupilOf1B1(LINA, "FEMALE");
        UUID in2 = school.pupil(SALIM, "MALE", ESTABLISHMENT_A2, school.year2, school.level7, school.class7B1);
        school.has(both, ESTABLISHMENT_A2, school.year2, school.class7B1);

        assertThat(school.myClasses(both)).containsExactly("Alpha Collège: 7B1 (1)");
        assertThat(school.get(both, StudentCalls.student(in1))).hasStatus(HttpStatus.OK);
        assertProblem(school.get(both, StudentCalls.student(in2)), HttpStatus.NOT_FOUND, "student.notFound");
        assertProblem(school.myClass(both, school.class1B1), HttpStatus.NOT_FOUND, "class.notFound");
    }

    // AC-14, AC-20: other roles, and the token of another organization
    @Test
    void myClasses_otherRolesOrOrganization_403() {
        for (TestUser caller : List.of(OWNER_A, DIRECTOR_A1, SECRETARY_A1)) {
            assertProblem(school.get(caller, MY_CLASSES), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertProblem(school.myClass(caller, school.class1B1), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
        assertProblem(
                new ApiCalls(mvc, fixture).get(MY_CLASSES, TEACHER, ORG_B), HttpStatus.FORBIDDEN, "tenant.forbidden");
    }

    // AC-21
    @Test
    void myClasses_suspendedOrganization_stillReadable() {
        school.has(TEACHER, ESTABLISHMENT_A1, school.year1, school.class1B1);
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertThat(school.myClasses(TEACHER)).hasSize(1);
        assertThat(school.myClass(TEACHER, school.class1B1)).hasStatus(HttpStatus.OK);
    }
}
