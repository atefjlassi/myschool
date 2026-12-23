package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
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

/**
 * F-102 AC-30 / design 9.1: the role gate of every F-102 operation, driven by the contract ({@code x-roles}).
 * TEACHER, PARENT (and any role outside {@code x-roles}) get {@code 403 auth.forbidden}; an OWNER passes the
 * gate. Bodies are valid so the gate, not validation, answers. Record scope is covered in checkpoint B
 * ({@code RecordScopeSecurityIT}).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentEndpointsRoleGateIT {

    private static final String ID = "00000000-0000-7000-8000-000000000991";
    private static final Map<String, Object> STUDENT_INPUT =
            Map.of("lastNameFr", "Testeur", "firstNameFr", "Enfant", "establishmentId", ID);

    private static final Map<String, Object> BODIES = Map.ofEntries(
            Map.entry("updateStudent", Map.of("version", 0)),
            Map.entry("archiveStudent", Map.of("version", 0, "archivedOn", "2026-12-01", "reason", "LEFT")),
            Map.entry("restoreStudent", Map.of("version", 0)),
            Map.entry("moveStudentToFamily", Map.of("version", 0, "targetFamilyId", ID)),
            Map.entry("changeStudentEstablishment", Map.of("version", 0, "establishmentId", ID)),
            Map.entry(
                    "registerFamily",
                    Map.of(
                            "guardians",
                            List.of(Map.of(
                                    "lastNameFr", "Testeur",
                                    "firstNameFr", "Parent",
                                    "relationship", "MOTHER",
                                    "phone", "20 000 999",
                                    "primary", true)),
                            "student",
                            STUDENT_INPUT)),
            Map.entry("lookupFamilyByPhone", Map.of("phone", "20 000 999")),
            Map.entry("updateFamily", Map.of("version", 0)),
            Map.entry("addStudentToFamily", Map.of("student", STUDENT_INPUT)),
            Map.entry("setPrimaryGuardian", Map.of("version", 0, "guardianId", ID)),
            Map.entry("addGuardian", Map.of("lastNameFr", "Testeur", "firstNameFr", "Parent", "relationship", "OTHER")),
            Map.entry("updateGuardian", Map.of("version", 0)),
            Map.entry("markStaffFamily", Map.of("fromMonth", "2026-10")),
            Map.entry(
                    "giveIndividualDiscounts",
                    Map.of(
                            "children",
                            List.of(Map.of("studentId", ID, "academicYearId", ID, "feeId", ID)),
                            "value",
                            Map.of("rate", "10"),
                            "fromMonth",
                            "2026-10",
                            "reason",
                            "Test")),
            Map.entry("enrollStudent", Map.of("academicYearId", ID, "offeredLevelId", ID)),
            Map.entry("changePlacement", Map.of("version", 0, "offeredLevelId", ID)),
            Map.entry("updateStudentNumbering", Map.of("prefix", "", "width", 5, "version", 0)));

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
    }

    static Stream<Operation> operations() {
        return OpenApiOperations.f102().stream();
    }

    static Stream<Operation> operationsWithoutSecretary() {
        return operations().filter(operation -> !operation.roles().contains("SECRETARY"));
    }

    // every body-taking F-102 operation has a body here (so validation never answers before the gate)
    @Test
    void bodies_coverEveryWriteWithBody() {
        assertThat(OpenApiOperations.f102())
                .filteredOn(operation ->
                        !operation.method().equals("get") && !operation.method().equals("delete"))
                .extracting(Operation::operationId)
                .containsExactlyInAnyOrderElementsOf(BODIES.keySet());
    }

    // AC-30: TEACHER and PARENT -> 403 on every F-102 operation
    @ParameterizedTest(name = "{0}")
    @MethodSource("operations")
    void operation_teacherOrParent_403(Operation operation) {
        for (TestUser user : List.of(TEACHER_A, PARENT_AB)) {
            assertProblem(call(operation, user, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
    }

    // rule 10: operations not open to SECRETARY refuse one (here SECRETARY of B, in B)
    @ParameterizedTest(name = "{0}")
    @MethodSource("operationsWithoutSecretary")
    void operation_secretaryWhereNotAllowed_403(Operation operation) {
        assertProblem(call(operation, SECRETARY_B, ORG_B), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // design 9.1: the OWNER passes every role gate
    @ParameterizedTest(name = "{0}")
    @MethodSource("operations")
    void operation_owner_passesRoleGate(Operation operation) {
        MvcTestResult result = call(operation, OWNER_A, ORG_A);

        assertThat(result.getResponse().getStatus())
                .as(operation + " " + Json.body(result))
                .isNotIn(HttpStatus.UNAUTHORIZED.value(), HttpStatus.FORBIDDEN.value());
    }

    private MvcTestResult call(Operation operation, TestUser user, UUID tenant) {
        String path = OpenApiOperations.concretePath(operation);
        String uri = operation.method().equals("delete") ? path + "?version=0" : path;
        var request = mvc.method(HttpMethod.valueOf(operation.method().toUpperCase()))
                .uri(uri)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant));
        Object body = BODIES.get(operation.operationId());
        if (body != null) {
            request = request.contentType(MediaType.APPLICATION_JSON).content(Json.write(body));
        }
        return request.exchange();
    }
}
