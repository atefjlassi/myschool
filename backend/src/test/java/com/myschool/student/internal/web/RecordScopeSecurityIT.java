package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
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
 * F-102 AC-28, ADR-0014 §1b: every operation marked {@code x-record-scope} in the contract answers {@code
 * 404 <entity>.notFound} to a DIRECTOR of E1 for a student of E2 or a family whose children are all in E2
 * (as for an unknown id), and does not answer 404 for the same operation on E1 records. Operations whose role
 * gate excludes DIRECTOR answer 403 first.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class RecordScopeSecurityIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentTestData data;
    private Records e1;
    private Records e2;
    private UUID otherE1Family;

    /** An enrolled student, its family (only child) and a non-primary guardian of that family. */
    record Records(UUID student, UUID family, UUID guardian, UUID enrollment) {}

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        data = new StudentTestData(fixture);
        e1 = records(ESTABLISHMENT_A1, "E1-001");
        e2 = records(ESTABLISHMENT_A2, "E2-001");
        otherE1Family = data.family(ORG_A);
        data.student(ORG_A, otherE1Family, ESTABLISHMENT_A1, "E1-002");
    }

    private Records records(UUID establishment, String matricule) {
        UUID family = data.family(ORG_A);
        UUID guardian = data.guardian(ORG_A, family, StudentTestData.nextPhone());
        UUID student = data.student(ORG_A, family, establishment, matricule);
        UUID enrollment = data.enrollment(ORG_A, student, fixture.insertStructure(ORG_A, establishment), true);
        return new Records(student, family, guardian, enrollment);
    }

    static Stream<Operation> recordScoped() {
        return OpenApiOperations.recordScoped().stream();
    }

    // the contract marks the 16 record-scoped operations of F-102 (design 9.1), the 4 of F-103 and the 4 of F-104
    @Test
    void contract_recordScopedOperations() {
        assertThat(OpenApiOperations.recordScoped()).hasSize(24);
        assertThat(OpenApiOperations.recordScoped())
                .extracting(Operation::operationId)
                .doesNotContain("addStudentToFamily");
    }

    // AC-28: out of scope -> 404 (or 403 when the role gate excludes DIRECTOR)
    @ParameterizedTest(name = "{0}")
    @MethodSource("recordScoped")
    void operation_directorOnOtherEstablishmentRecord_404(Operation operation) {
        MvcTestResult result = call(operation, e2, DIRECTOR_A1);

        if (!operation.roles().contains("DIRECTOR")) {
            assertProblem(result, HttpStatus.FORBIDDEN, "auth.forbidden");
            return;
        }
        String code = operation.recordScope().equals("STUDENT") ? "student.notFound" : "family.notFound";
        assertProblem(result, HttpStatus.NOT_FOUND, code);
        // same answer as an unknown id
        assertProblem(
                call(
                        operation,
                        new Records(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID()),
                        DIRECTOR_A1),
                HttpStatus.NOT_FOUND,
                code);
    }

    // AC-28: in scope -> never 404 (2xx, 400 or 409), never 5xx
    @ParameterizedTest(name = "{0}")
    @MethodSource("recordScoped")
    void operation_directorOnOwnEstablishmentRecord_not404(Operation operation) {
        if (!operation.roles().contains("DIRECTOR")) {
            return;
        }
        MvcTestResult result = call(operation, e1, DIRECTOR_A1);

        if (operation.method().equals("get")) {
            // reads (detail, history): exactly 200 in scope
            assertThat(result).as(operation + " " + Json.body(result)).hasStatus(HttpStatus.OK);
            return;
        }
        assertThat(result.getResponse().getStatus())
                .as(operation + " " + Json.body(result))
                .isNotIn(HttpStatus.NOT_FOUND.value(), HttpStatus.FORBIDDEN.value())
                .isLessThan(500);
    }

    // review #9: the record-scoped reads are getStudent, its enrollments, getFamily and the two histories
    @Test
    void contract_recordScopedReads() {
        assertThat(OpenApiOperations.recordScoped())
                .filteredOn(operation -> operation.method().equals("get"))
                .extracting(Operation::operationId)
                .containsExactlyInAnyOrder(
                        "getStudent",
                        "listStudentHistory",
                        "listEnrollments",
                        "getFamily",
                        "listFamilyHistory",
                        // F-104
                        "getFamilyFees");
    }

    // AC-28: a family with children in E1 and E2 is visible; the E2 child is projected
    @Test
    void getFamily_childrenInBothEstablishments_e2Projected() {
        data.student(ORG_A, e1.family(), ESTABLISHMENT_A2, "E2-009");

        JsonNode family = new StudentCalls(mvc, fixture).get(StudentCalls.family(e1.family()), SECRETARY_A1, ORG_A);

        assertThat(family.get("children")).hasSize(2);
        assertThat(family.get("children").get(0).get("inScope").asBoolean()).isTrue();
        JsonNode projected = family.get("children").get(1);
        assertThat(projected.get("inScope").asBoolean()).isFalse();
        assertThat(projected.get("id").isNull()).isTrue();
        assertThat(projected.get("matricule").isNull()).isTrue();
        assertThat(projected.get("status").isNull()).isTrue();
    }

    private MvcTestResult call(Operation operation, Records records, TestUser user) {
        String path = operation
                .path()
                .replace("{studentId}", records.student().toString())
                .replace("{familyId}", records.family().toString())
                .replace("{guardianId}", records.guardian().toString())
                .replace("{enrollmentId}", records.enrollment().toString());
        String uri = operation.method().equals("delete") ? path + "?version=0" : path;
        var request = mvc.method(HttpMethod.valueOf(operation.method().toUpperCase()))
                .uri(uri)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, ORG_A));
        Object body = body(operation.operationId(), records);
        if (body != null) {
            request = request.contentType(MediaType.APPLICATION_JSON).content(Json.write(body));
        }
        return request.exchange();
    }

    private Object body(String operationId, Records records) {
        return switch (operationId) {
            case "updateStudent", "restoreStudent", "updateFamily", "updateGuardian" -> Map.of("version", 0);
            case "archiveStudent" -> Map.of("version", 0, "archivedOn", "2026-12-01", "reason", "LEFT");
            case "moveStudentToFamily" -> Map.of("version", 0, "targetFamilyId", otherE1Family);
            case "changeStudentEstablishment" -> Map.of("version", 0, "establishmentId", ESTABLISHMENT_A1);
            case "setPrimaryGuardian" -> Map.of("version", 0, "guardianId", records.guardian());
            case "enrollStudent" -> Map.of("academicYearId", UUID.randomUUID(), "offeredLevelId", UUID.randomUUID());
            case "changePlacement" -> Map.of("version", 0, "offeredLevelId", UUID.randomUUID());
            case "markStaffFamily" ->
                Map.of("fromMonth", java.time.YearMonth.now().toString());
            case "giveIndividualDiscounts" ->
                Map.of(
                        "children",
                        java.util.List.of(Map.of(
                                "studentId",
                                records.student(),
                                "academicYearId",
                                UUID.randomUUID(),
                                "feeId",
                                UUID.randomUUID())),
                        "value",
                        Map.of("rate", "10"),
                        "fromMonth",
                        "2026-10",
                        "reason",
                        "Test");
            case "addGuardian" -> Map.of("lastNameFr", "Testeur", "firstNameFr", "Oncle", "relationship", "OTHER");
            default -> null;
        };
    }
}
