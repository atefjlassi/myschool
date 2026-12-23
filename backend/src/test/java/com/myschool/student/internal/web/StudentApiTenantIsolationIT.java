package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-102 AC-29 (backend/CLAUDE.md: every endpoint gets a tenant-isolation test): for every F-102 operation,
 * the OWNER of tenant B, acting with tenant A's ids and data, reads and changes nothing of A: record
 * operations answer 404, lists are empty, the phone lookup says {@code found: false}, a registration into
 * A's establishment is refused, and A's rows are unchanged.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentApiTenantIsolationIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private UUID familyA;
    private UUID studentA;
    private UUID enrollmentA;
    private TenantFixture.StructureIds structureA;
    private UUID guardianA;
    private String phoneA;
    private String snapshotBefore;
    private UUID studentB;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        StudentTestData data = new StudentTestData(fixture);
        familyA = data.family(ORG_A);
        phoneA = StudentTestData.nextPhone();
        guardianA = data.guardian(ORG_A, familyA, phoneA);
        studentA = data.student(ORG_A, familyA, ESTABLISHMENT_A1, "A-0001");
        structureA = fixture.insertStructure(ORG_A, ESTABLISHMENT_A1);
        enrollmentA = data.enrollment(ORG_A, studentA, structureA, true);
        // tenant B has a family of its own, as a move target
        UUID familyB = data.family(ORG_B);
        studentB = data.student(ORG_B, familyB, ESTABLISHMENT_B1, "B-0001");
        snapshotBefore = snapshotOfA();
    }

    @AfterEach
    void tenantA_unchanged() {
        assertThat(snapshotOfA()).isEqualTo(snapshotBefore);
        assertThat(fixture.auditRows().stream().filter(row -> ORG_A.equals(row.get("tenant_id"))))
                .noneMatch(row -> "ok".equals(row.get("outcome")));
    }

    /** Ids, versions and key columns of tenant A's F-102 rows. */
    private String snapshotOfA() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT (SELECT string_agg(s.id::text || ':' || s.version || ':' || s.status || ':'"
                        + " || s.establishment_id::text || ':' || s.family_id::text, ',' ORDER BY s.id) FROM student s"
                        + " WHERE s.tenant_id = :t) || '|' || (SELECT string_agg(g.id::text || ':' || g.version, ','"
                        + " ORDER BY g.id) FROM guardian g WHERE g.tenant_id = :t) || '|' || (SELECT"
                        + " string_agg(f.id::text || ':' || f.version, ',' ORDER BY f.id) FROM family f"
                        + " WHERE f.tenant_id = :t) || '|' || (SELECT string_agg(e.id::text || ':' || e.version ||"
                        + " ':' || p.id::text || ':' || p.version, ',') FROM enrollment e JOIN enrollment_placement p"
                        + " ON p.enrollment_id = e.id WHERE e.tenant_id = :t)")
                .param("t", ORG_A)
                .query(String.class)
                .single());
    }

    // F-103: B enrolls its own student with A's year, level and class -> 400; adds A's student to B's class -> 400
    @Test
    void enrollOwnStudent_withTenantAStructure_400() {
        TenantFixture.StructureIds structureB = fixture.insertStructure(ORG_B, ESTABLISHMENT_B1);
        String uri = "/api/v1/students/" + studentB + "/enrollments";

        assertThat(StudentCalls.errors(send(
                        uri,
                        Map.of("academicYearId", structureA.yearId(), "offeredLevelId", structureA.offeredLevelId()))))
                .containsExactly("academicYearId:validation.invalid");
        assertThat(StudentCalls.errors(send(
                        uri,
                        Map.of("academicYearId", structureB.yearId(), "offeredLevelId", structureA.offeredLevelId()))))
                .containsExactly("offeredLevelId:enrollment.levelInvalid");
        assertThat(StudentCalls.errors(send(
                        uri,
                        Map.of(
                                "academicYearId", structureB.yearId(),
                                "offeredLevelId", structureB.offeredLevelId(),
                                "schoolClassId", structureA.classId()))))
                .containsExactly("schoolClassId:enrollment.classInvalid");
        assertThat(StudentCalls.errors(send(
                        "/api/v1/establishments/" + ESTABLISHMENT_B1 + "/academic-years/" + structureB.yearId()
                                + "/school-classes/" + structureB.classId() + "/students",
                        Map.of("studentIds", java.util.List.of(studentA)))))
                .containsExactly("studentIds[0]:enrollment.notCandidate");
    }

    // review #8: B moves its own student into A's family -> 404 family.notFound; B's student unchanged
    @Test
    void moveOwnStudent_intoTenantAFamily_404() {
        MvcTestResult result =
                send("/api/v1/students/" + studentB + "/move-family", Map.of("version", 0, "targetFamilyId", familyA));

        assertProblem(result, HttpStatus.NOT_FOUND, "family.notFound");
        assertThat(studentBRow()).isEqualTo("0:" + ESTABLISHMENT_B1);
    }

    // review #8: B moves its own student to A's establishment: unknown in B -> 400 validation.invalid
    // (StudentAccess.requireEstablishment: OWNER_B's scope is organization-wide, A's establishment does not
    // exist in tenant B); B's student unchanged
    @Test
    void changeOwnStudentEstablishment_toTenantAEstablishment_400() {
        MvcTestResult result = send(
                "/api/v1/students/" + studentB + "/change-establishment",
                Map.of("version", 0, "establishmentId", ESTABLISHMENT_A1));

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(StudentCalls.errors(result)).containsExactly("establishmentId:validation.invalid");
        assertThat(studentBRow()).isEqualTo("0:" + ESTABLISHMENT_B1);
    }

    // review #8: guardian phones are unique per organization only: B registers a phone A already uses -> 201
    @Test
    void registerInB_withPhoneUsedInA_created() {
        MvcTestResult result = send(
                "/api/v1/families",
                StudentCalls.registration(
                        phoneA,
                        Map.of("lastNameFr", "Testeur", "firstNameFr", "Enfant", "establishmentId", ESTABLISHMENT_B1)));

        assertThat(result).hasStatus(HttpStatus.CREATED);
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM guardian WHERE phone = ?")
                        .param(phoneA)
                        .query(Long.class)
                        .single()))
                .isEqualTo(2);
    }

    private MvcTestResult send(String uri, Object body) {
        return mvc.post()
                .uri(uri)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_B, ORG_B))
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.write(body))
                .exchange();
    }

    /** {@code version:establishment_id} of B's student. */
    private String studentBRow() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT version || ':' || establishment_id FROM student WHERE id = ?")
                .param(studentB)
                .query(String.class)
                .single());
    }

    static Stream<Operation> operations() {
        return OpenApiOperations.f102().stream();
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("operations")
    void operation_ownerOfB_withTenantAData_seesAndChangesNothing(Operation operation) {
        MvcTestResult result = call(operation);
        int status = result.getResponse().getStatus();
        JsonNode body = Json.body(result);

        switch (operation.operationId()) {
            case "listStudents", "listFamilies" -> {
                assertThat(status).isEqualTo(200);
                assertThat(body.get("content"))
                        .as(operation.toString())
                        .allSatisfy(item -> assertThat(item.toString())
                                .doesNotContain(studentA.toString())
                                .doesNotContain(familyA.toString()));
            }
            case "lookupFamilyByPhone" -> {
                assertThat(status).isEqualTo(200);
                assertThat(body.get("found").asBoolean()).isFalse();
            }
            case "registerFamily" ->
                assertThat(status).as(operation + " " + body).isEqualTo(400);
            case "getStudentNumbering", "updateStudentNumbering" ->
                assertThat(status).isIn(200, 409);
            default -> assertThat(status).as(operation + " " + body).isEqualTo(404);
        }
    }

    private MvcTestResult call(Operation operation) {
        String path = operation
                .path()
                .replace("{studentId}", studentA.toString())
                .replace("{familyId}", familyA.toString())
                .replace("{guardianId}", guardianA.toString())
                .replace("{enrollmentId}", enrollmentA.toString());
        String uri = switch (operation.operationId()) {
            case "listStudents" -> path + "?status=ALL&schoolClass=" + structureA.classId();
            case "listFamilies" -> path + "?q=" + phoneA.substring(1);
            case "deleteStudent", "deleteFamily", "removeGuardian", "cancelEnrollment", "unmarkStaffFamily" ->
                path + "?version=0";
            default -> path;
        };
        var request = mvc.method(HttpMethod.valueOf(operation.method().toUpperCase()))
                .uri(uri)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_B, ORG_B));
        Object body = body(operation.operationId());
        if (body != null) {
            request = request.contentType(MediaType.APPLICATION_JSON).content(Json.write(body));
        }
        return request.exchange();
    }

    private Object body(String operationId) {
        Map<String, Object> studentInput =
                Map.of("lastNameFr", "Testeur", "firstNameFr", "Enfant", "establishmentId", ESTABLISHMENT_A1);
        return switch (operationId) {
            case "updateStudent", "restoreStudent", "updateFamily", "updateGuardian" -> Map.of("version", 0);
            case "archiveStudent" -> Map.of("version", 0, "archivedOn", "2026-12-01", "reason", "LEFT");
            case "moveStudentToFamily" -> Map.of("version", 0, "targetFamilyId", familyA);
            case "changeStudentEstablishment" -> Map.of("version", 0, "establishmentId", ESTABLISHMENT_B1);
            case "setPrimaryGuardian" -> Map.of("version", 0, "guardianId", guardianA);
            case "enrollStudent" ->
                Map.of("academicYearId", structureA.yearId(), "offeredLevelId", structureA.offeredLevelId());
            case "changePlacement" -> Map.of("version", 0, "offeredLevelId", structureA.offeredLevelId());
            case "markStaffFamily" -> Map.of("fromMonth", "2026-10");
            case "giveIndividualDiscounts" ->
                Map.of(
                        "children",
                        List.of(Map.of(
                                "studentId",
                                studentA,
                                "academicYearId",
                                structureA.yearId(),
                                "feeId",
                                structureA.yearId())),
                        "value",
                        Map.of("rate", "10"),
                        "fromMonth",
                        "2026-10",
                        "reason",
                        "Test");
            case "addGuardian" -> Map.of("lastNameFr", "Testeur", "firstNameFr", "Oncle", "relationship", "OTHER");
            case "registerFamily" ->
                Map.of(
                        "guardians",
                        List.of(Map.of(
                                "lastNameFr",
                                "Testeur",
                                "firstNameFr",
                                "Mère",
                                "relationship",
                                "MOTHER",
                                "phone",
                                "20 111 222",
                                "primary",
                                true)),
                        "student",
                        studentInput);
            case "addStudentToFamily" ->
                Map.of(
                        "student",
                        Map.of("lastNameFr", "Testeur", "firstNameFr", "Enfant", "establishmentId", ESTABLISHMENT_B1));
            case "lookupFamilyByPhone" -> Map.of("phone", phoneA);
            case "updateStudentNumbering" -> Map.of("prefix", "B-", "width", 5, "version", 0);
            default -> null;
        };
    }
}
