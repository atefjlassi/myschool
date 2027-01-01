package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * F-101 AC-10 / ADR-0014: every operation flagged {@code x-establishment-scoped} in the contract, called
 * on establishment A2: a DIRECTOR of A1 gets 403, the OWNER is not refused, roles outside {@code x-roles}
 * get 403. Owner-only operations refuse a DIRECTOR even on their own establishment. Requests carry a
 * valid body so the authorization decision, not bean validation, answers.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class EstablishmentScopeSecurityIT {

    private static final Map<String, Object> FEE = Map.of(
            "kind",
            "TUITION",
            "nameFr",
            "Scolarité",
            "rhythm",
            "ONCE",
            "periods",
            List.of(Map.of("key", "ONCE")),
            "prices",
            List.of());

    private static final Map<String, Object> SHARING =
            Map.of("installmentId", UUID.randomUUID(), "amount", "1.000", "left", "1.000");

    private static final Map<String, Object> CHEQUE = Map.of("id", UUID.randomUUID(), "version", 0);

    /** A query that passes bean validation, per operation that needs one. */
    private static final Map<String, String> QUERIES = Map.of(
            "listFamilyAccounts",
            "?q=test",
            "listCheques",
            "?group=TO_DEPOSIT",
            "getPaymentGrid",
            "?offeredLevelId=" + UUID.randomUUID(),
            "getPaymentGridTotals",
            "?offeredLevelId=" + UUID.randomUUID());

    /** A body that passes bean validation, per operation. */
    private static final Map<String, Object> BODIES = Map.ofEntries(
            Map.entry("createEstablishment", Map.of("nameFr", "École Z", "cycles", List.of("PRIMARY"))),
            Map.entry("updateEstablishment", Map.of("version", 0)),
            Map.entry("updateOrganizationProfile", Map.of("version", 0)),
            Map.entry("createAcademicYear", ApiCalls.yearBody("2030-2031")),
            Map.entry("replaceAcademicYear", withVersion(ApiCalls.yearBody("2030-2031"))),
            Map.entry("setOfferedLevels", Map.of("levels", List.of())),
            Map.entry("updateOfferedLevel", Map.of("version", 0)),
            Map.entry(
                    "createSchoolClasses",
                    Map.of(
                            "classes",
                            List.of(ApiCalls.newClass(UUID.randomUUID().toString(), "Z1")))),
            Map.entry("updateSchoolClass", Map.of("version", 0)),
            Map.entry("addStudentsToClass", Map.of("studentIds", List.of(UUID.randomUUID()))),
            Map.entry(
                    "createStudentImport",
                    Map.of(
                            "fileName",
                            "x.xlsx",
                            "families",
                            List.of(Map.of(
                                    "guardian",
                                    Map.of("firstNameAr", "سامي", "lastNameAr", "الزواري"),
                                    "students",
                                    List.of(Map.of("firstNameAr", "لينا", "lastNameAr", "الزواري")))))),
            Map.entry("createSchoolService", Map.of("type", "CLUB", "nameFr", "Club Z")),
            Map.entry("updateSchoolService", Map.of("version", 0)),
            // F-104
            Map.entry("createFeePlan", Map.of()),
            Map.entry("updateFeePlan", Map.of("version", 0)),
            Map.entry("addFee", Map.of("version", 0, "fee", FEE)),
            Map.entry("stopFee", Map.of("version", 0, "fromMonth", "2026-10")),
            Map.entry("previewFeePlanChange", Map.of("fromMonth", "2026-10", "fee", FEE)),
            Map.entry("activateFeePlan", Map.of("version", 0, "lateStudents", "BILLING_START")),
            Map.entry("previewStudentFeeEffect", Map.of("action", "ARCHIVE", "date", "2026-10-01")),
            Map.entry("addSubscriptions", Map.of("studentIds", List.of(UUID.randomUUID()), "fromMonth", "2026-10")),
            Map.entry("endSubscription", Map.of("version", 0, "lastMonth", "2026-10")),
            Map.entry("correctInstallment", Map.of("version", 0, "amount", "1.000", "reason", "Test")),
            Map.entry("endStudentDiscount", Map.of("version", 0, "lastMonth", "2026-10")),
            Map.entry("decideFeeReview", Map.of("version", 0, "decision", "KEEP")),
            Map.entry("setFirstMonth", Map.of("version", 0, "month", "2026-10")),
            Map.entry("replaceFee", Map.of("version", 0, "fee", FEE)),
            Map.entry(
                    "replaceDiscountRules",
                    Map.of(
                            "version",
                            0,
                            "rules",
                            Map.of("sibling", List.of(), "siblingFeeIds", List.of(), "staffFeeIds", List.of()))),
            // F-105
            Map.entry("proposeSharing", Map.of("means", List.of(Map.of("method", "CASH", "amount", "1.000")))),
            Map.entry(
                    "previewPaymentEffect",
                    Map.of("action", "USE_CREDIT", "familyId", UUID.randomUUID(), "amount", "1.000")),
            Map.entry("printReceipt", Map.of("language", "fr")),
            Map.entry("cancelPayment", Map.of("version", 0, "reason", "Test")),
            Map.entry("clearPaymentMeans", Map.of("version", 0, "date", "2026-10-01")),
            Map.entry("rejectPaymentMeans", Map.of("version", 0, "date", "2026-10-01", "reason", "OTHER")),
            Map.entry("returnPaymentMeans", Map.of("version", 0, "date", "2026-10-01", "reason", "Test")),
            Map.entry("putBackPaymentMeans", Map.of("version", 0)),
            Map.entry("cancelRefund", Map.of("version", 0, "reason", "Test")),
            Map.entry(
                    "recordRefund",
                    Map.of(
                            "idempotencyKey",
                            UUID.randomUUID(),
                            "amount",
                            "1.000",
                            "method",
                            "CASH",
                            "refundDate",
                            "2026-10-01",
                            "reason",
                            "Test")),
            Map.entry("useCredit", Map.of("idempotencyKey", UUID.randomUUID(), "sharing", List.of(SHARING))),
            Map.entry(
                    "recordPayment",
                    Map.of(
                            "idempotencyKey",
                            UUID.randomUUID(),
                            "familyId",
                            UUID.randomUUID(),
                            "payerGuardianId",
                            UUID.randomUUID(),
                            "paymentDate",
                            "2026-10-01",
                            "means",
                            List.of(Map.of("method", "CASH", "amount", "1.000")),
                            "sharing",
                            List.of(SHARING))),
            // F-106
            Map.entry(
                    "payGridMonth",
                    Map.of("idempotencyKey", UUID.randomUUID(), "left", "1.000", "paymentDate", "2026-10-01")),
            Map.entry("undoGridPayment", Map.of("version", 0, "reason", "Test")),
            Map.entry("depositCheques", Map.of("cheques", List.of(CHEQUE), "date", "2026-10-01")),
            Map.entry("clearCheques", Map.of("cheques", List.of(CHEQUE), "date", "2026-10-01")),
            Map.entry("undoChequeDeposits", Map.of("cheques", List.of(CHEQUE))),
            // F-110
            Map.entry("createOpeningBalanceFile", Map.of("language", "FR")),
            Map.entry(
                    "saveOpeningBalances",
                    Map.of("source", "MANUAL", "rows", List.of(Map.of("studentId", UUID.randomUUID())))),
            Map.entry("previewOpeningBalances", Map.of("rows", List.of(Map.of("studentId", UUID.randomUUID())))),
            // F-111
            Map.entry("addTeacherClasses", Map.of("schoolClassIds", List.of(UUID.randomUUID()))),
            // F-201
            Map.entry("createSubject", Map.of("nameFr", "Robotique", "nameAr", "الروبوتيك")),
            Map.entry("updateSubject", Map.of("version", 0, "nameFr", "Robotique", "nameAr", "الروبوتيك")),
            Map.entry("fillUsualSubjects", Map.of("offeredLevelIds", List.of(UUID.randomUUID()))),
            Map.entry("setLevelSubjects", Map.of("version", 0, "subjects", List.of())),
            Map.entry(
                    "setTeacherSubjects",
                    Map.of("schoolClassIds", List.of(UUID.randomUUID()), "levelSubjectIds", List.of())),
            // F-102 OWNER-only operations (ownerOnlyOperations below): valid bodies, so the role gate answers
            Map.entry(
                    "changeStudentEstablishment",
                    Map.of("version", 0, "establishmentId", "00000000-0000-7000-8000-000000000501")),
            Map.entry("updateStudentNumbering", Map.of("prefix", "", "width", 5, "version", 0)));

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
    }

    static Stream<Operation> scopedOperations() {
        return OpenApiOperations.establishmentScoped().stream();
    }

    static Stream<Operation> ownerOnlyOperations() {
        return OpenApiOperations.all().stream()
                .filter(operation -> operation.roles().equals(List.of("OWNER")));
    }

    // The contract flags exactly the 20 {establishmentId} operations of F-101 design 7, the 2 of F-103, the 4 of
    // F-109, the 21 of F-104, the 19 of F-105, the 12 of F-106, the 4 of F-111, the 6 of F-110
    // and the 10 of F-201
    @Test
    void contract_flaggedOperations_all() {
        assertThat(OpenApiOperations.establishmentScoped()).hasSize(98);
        assertThat(ownerOnlyOperations().map(Operation::operationId))
                .containsExactlyInAnyOrder(
                        "updateOrganizationProfile",
                        "createEstablishment",
                        "updateEstablishment",
                        "deleteEstablishment",
                        // F-102 (record-scoped / tenant singleton, not establishment-scoped)
                        "changeStudentEstablishment",
                        "deleteFamily",
                        "updateStudentNumbering",
                        // F-106 AC-31
                        "getMoneyTotals",
                        "getPaymentGridTotals",
                        // F-107 AC-30
                        "listStaffHistory");
    }

    // AC-10: DIRECTOR of A1 on A2 -> 403 auth.forbidden
    @ParameterizedTest(name = "{0}")
    @MethodSource("scopedOperations")
    void scopedOperation_directorOfOtherEstablishment_403(Operation operation) {
        assertProblem(call(operation, DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // AC-10: the OWNER (organization-wide) is not refused on A2 (2xx, 400, 404 or 409)
    @ParameterizedTest(name = "{0}")
    @MethodSource("scopedOperations")
    void scopedOperation_owner_notRefused(Operation operation) {
        MvcTestResult result = call(operation, OWNER_A, ORG_A);

        assertThat(result.getResponse().getStatus())
                .as(operation + " " + Json.body(result))
                .isNotIn(HttpStatus.UNAUTHORIZED.value(), HttpStatus.FORBIDDEN.value())
                .isLessThan(500);
    }

    static Stream<Operation> directorScopedOperations() {
        return scopedOperations().filter(operation -> operation.roles().contains("DIRECTOR"));
    }

    // AC-10: a DIRECTOR of A1 passes authorization on A1 for every operation open to DIRECTOR
    @ParameterizedTest(name = "{0}")
    @MethodSource("directorScopedOperations")
    void scopedOperation_directorOnOwnEstablishment_notRefused(Operation operation) {
        String path = OpenApiOperations.concretePath(operation)
                .replace(ESTABLISHMENT_A2.toString(), ESTABLISHMENT_A1.toString());

        MvcTestResult result = call(operation, path, DIRECTOR_A1, ORG_A);

        assertThat(result.getResponse().getStatus())
                .as(operation + " " + Json.body(result))
                .isNotIn(HttpStatus.UNAUTHORIZED.value(), HttpStatus.FORBIDDEN.value())
                .isLessThan(500);
    }

    // AC-10: roles outside x-roles (TEACHER of A, SECRETARY of B) -> 403; SECRETARY of B where allowed -> 404
    @ParameterizedTest(name = "{0}")
    @MethodSource("scopedOperations")
    void scopedOperation_otherRoles_403(Operation operation) {
        for (Object[] user : List.of(new Object[] {TEACHER_A, ORG_A}, new Object[] {SECRETARY_B, ORG_B})) {
            MvcTestResult result = call(operation, (TestUser) user[0], (UUID) user[1]);
            if (user[0] == SECRETARY_B && operation.roles().contains("SECRETARY")) {
                // F-103: a role that passes, in another tenant: the establishment does not exist there
                assertProblem(result, HttpStatus.NOT_FOUND, "establishment.notFound");
            } else {
                assertProblem(result, HttpStatus.FORBIDDEN, "auth.forbidden");
            }
        }
    }

    // AC-10: OWNER-only operations refuse a DIRECTOR, even on their own establishment A1
    @ParameterizedTest(name = "{0}")
    @MethodSource("ownerOnlyOperations")
    void ownerOnlyOperation_directorOnOwnEstablishment_403(Operation operation) {
        String path = OpenApiOperations.concretePath(operation)
                .replace(ESTABLISHMENT_A2.toString(), ESTABLISHMENT_A1.toString());
        assertProblem(call(operation, path, DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    private MvcTestResult call(Operation operation, TestUser user, UUID tenant) {
        return call(operation, OpenApiOperations.concretePath(operation), user, tenant);
    }

    private MvcTestResult call(Operation operation, String path, TestUser user, UUID tenant) {
        String uri = operation.method().equals("delete") ? path + "?version=0" : path;
        uri += QUERIES.getOrDefault(operation.operationId(), "");
        if (List.of("previewStudentImport", "previewOpeningBalanceFile").contains(operation.operationId())) {
            return mvc.post()
                    .uri(uri)
                    .multipart()
                    .file(new MockMultipartFile("file", "x.xlsx", "application/octet-stream", new byte[] {1}))
                    .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant))
                    .exchange();
        }
        var request = mvc.method(HttpMethod.valueOf(operation.method().toUpperCase()))
                .uri(uri)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant));
        Object body = BODIES.get(operation.operationId());
        if (body != null) {
            request = request.contentType(MediaType.APPLICATION_JSON).content(Json.write(body));
        }
        return request.exchange();
    }

    private static Map<String, Object> withVersion(Map<String, Object> body) {
        body.put("version", 0);
        return body;
    }
}
