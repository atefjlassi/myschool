package com.myschool.testsupport;

import static com.myschool.testsupport.EnrollmentTestData.YEAR_START;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;

import com.myschool.student.PersonNames;
import com.myschool.testsupport.TenantFixture.TestUser;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-111: ORG_A with a running year in both schools and classes, and {@link #TEACHER}, who teaches in school 1 and has no
 * class yet. Everything is written through the owner connection.
 */
public final class TeachingSchool {

    public static final TestUser TEACHER = StaffSchool.person("amine", "Amine G.");
    public static final String MY_CLASSES = "/api/v1/my-classes";

    public final StaffSchool staff;
    public final EnrollmentTestData structure;
    public final StudentTestData students;
    public final UUID year1;
    public final UUID level1;
    public final UUID level2;
    public final UUID class1B1;
    public final UUID class1B2;
    public final UUID class2B1;
    public final UUID year2;
    public final UUID level7;
    /** In school 2. */
    public final UUID class7B1;
    /** The TEACHER access of {@link #TEACHER} in school 1. */
    public final UUID access1;

    private final TenantFixture fixture;
    private final ApiCalls api;
    private int matricules;

    public TeachingSchool(TenantFixture fixture, MockMvcTester mvc) {
        this.fixture = fixture;
        this.api = new ApiCalls(mvc, fixture);
        this.staff = new StaffSchool(fixture, mvc).reset().withDirectorOfAll();
        this.structure = new EnrollmentTestData(fixture);
        this.students = new StudentTestData(fixture);
        year1 = structure.runningYear(ORG_A, ESTABLISHMENT_A1);
        level1 = structure.level(ORG_A, ESTABLISHMENT_A1, year1, CatalogIds.PRIMARY_1, "1B");
        level2 = structure.level(ORG_A, ESTABLISHMENT_A1, year1, CatalogIds.PRIMARY_2, "2B");
        class1B1 = structure.schoolClass(ORG_A, ESTABLISHMENT_A1, year1, level1, "1B1", 30);
        class1B2 = structure.schoolClass(ORG_A, ESTABLISHMENT_A1, year1, level1, "1B2", null);
        class2B1 = structure.schoolClass(ORG_A, ESTABLISHMENT_A1, year1, level2, "2B1", 30);
        year2 = structure.runningYear(ORG_A, ESTABLISHMENT_A2);
        level7 = structure.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PRIMARY_1, "7B");
        class7B1 = structure.schoolClass(ORG_A, ESTABLISHMENT_A2, year2, level7, "7B1", 30);
        staff.create(TEACHER);
        access1 = staff.access(ORG_A, TEACHER, "TEACHER", ESTABLISHMENT_A1);
    }

    /** An active pupil of the class since the first day of the year; returns the student id. */
    public UUID pupil(PersonNames names, String gender, UUID establishmentId, UUID yearId, UUID levelId, UUID classId) {
        UUID student = students.student(
                ORG_A,
                students.family(ORG_A),
                establishmentId,
                "P-%03d".formatted(++matricules),
                "ACTIVE",
                names,
                LocalDate.of(2016, 3, 14));
        structure.update("UPDATE student SET gender = ? WHERE id = ?", gender, student);
        structure.enrolled(ORG_A, student, establishmentId, yearId, levelId, classId, YEAR_START);
        return student;
    }

    /** A link written directly, so that a test does not depend on the code that gives classes. */
    public void has(TestUser teacher, UUID establishmentId, UUID yearId, UUID classId) {
        structure.update(
                "INSERT INTO teacher_class (tenant_id, user_id, establishment_id, academic_year_id, school_class_id,"
                        + " from_date) VALUES (?, ?, ?, ?, ?, ?)",
                ORG_A,
                teacher.id(),
                establishmentId,
                yearId,
                classId,
                YEAR_START);
    }

    /** Names of the classes that the teacher has in the database, whatever the year. */
    public List<String> openLinks(TestUser teacher) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT c.name FROM teacher_class t JOIN school_class c ON c.id = t.school_class_id"
                        + " WHERE t.user_id = ? AND t.to_date IS NULL ORDER BY 1")
                .param(teacher.id())
                .query(String.class)
                .list());
    }

    // ------------------------------------------------------------------------------------- calls in ORG_A

    public static String classesOf(UUID establishmentId, UUID userId) {
        return ApiCalls.establishment(establishmentId) + "/teachers/" + userId + "/classes";
    }

    public static String teachersOf(UUID establishmentId, UUID yearId, UUID classId) {
        return ApiCalls.classes(establishmentId, yearId) + "/" + classId + "/teachers";
    }

    public MvcTestResult give(TestUser caller, UUID establishmentId, TestUser teacher, UUID... classIds) {
        return api.post(
                classesOf(establishmentId, teacher.id()), Map.of("schoolClassIds", List.of(classIds)), caller, ORG_A);
    }

    public MvcTestResult take(TestUser caller, UUID establishmentId, TestUser teacher, UUID classId) {
        return api.post(classesOf(establishmentId, teacher.id()) + "/" + classId + "/remove", null, caller, ORG_A);
    }

    public MvcTestResult get(TestUser caller, String uri) {
        return api.get(uri, caller, ORG_A);
    }

    public MvcTestResult myClass(TestUser caller, UUID classId) {
        return get(caller, MY_CLASSES + "/" + classId);
    }

    /** {@code school: class (pupils)} of "Mes classes", in the order of the answer. */
    public List<String> myClasses(TestUser caller) {
        List<String> found = new ArrayList<>();
        for (JsonNode school : Json.body(get(caller, MY_CLASSES)).get("schools")) {
            for (JsonNode item : school.get("classes")) {
                found.add(school.get("establishment").get("nameFr").asString() + ": "
                        + item.get("name").asString() + " ("
                        + item.get("pupilCount").asLong() + ")");
            }
        }
        return found;
    }

    /** Values of a text field of each element. */
    public static List<String> texts(JsonNode list, String field) {
        List<String> found = new ArrayList<>();
        list.forEach(item -> found.add(
                item.get(field) == null || item.get(field).isNull()
                        ? null
                        : item.get(field).asString()));
        return found;
    }
}
