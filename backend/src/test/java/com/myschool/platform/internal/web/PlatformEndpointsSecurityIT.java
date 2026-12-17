package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * F-004 AC-12: every {@code /api/v1/platform/**} operation of the contract, for every tenant role:
 * {@code 403 auth.forbidden} and a {@code platform.access denied} audit row; no token {@code 401};
 * the platform admin is never refused.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class PlatformEndpointsSecurityIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    static Stream<Arguments> tenantUsersByOperation() {
        List<Object[]> users = List.of(
                new Object[] {OWNER_A, ORG_A},
                new Object[] {SECRETARY_B, ORG_B},
                new Object[] {PARENT_AB, ORG_B},
                new Object[] {TEACHER_A, ORG_A});
        return OpenApiOperations.platform().stream()
                .flatMap(operation -> users.stream().map(user -> Arguments.of(operation, user[0], user[1])));
    }

    static Stream<Operation> operations() {
        return OpenApiOperations.platform().stream();
    }

    // AC-12
    @ParameterizedTest(name = "{0} as {1}")
    @MethodSource("tenantUsersByOperation")
    void platformOperation_tenantUser_403AndDeniedAudit(Operation operation, TestUser user, UUID tenant) {
        MvcTestResult result = call(operation, fixture.bearer(user, tenant));

        assertProblem(result, HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(fixture.auditRows("platform.access"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "denied")
                        .containsEntry("reason", "http")
                        .containsEntry("actor_user_id", user.id())
                        .containsEntry("error_code", "auth.forbidden"));
    }

    // AC-12
    @ParameterizedTest(name = "{0}")
    @MethodSource("operations")
    void platformOperation_noToken_401(Operation operation) {
        assertProblem(call(operation, null), HttpStatus.UNAUTHORIZED, "auth.unauthenticated");
    }

    // AC-12: the platform admin passes authorization (the answer may be 2xx, 400 or 404)
    @ParameterizedTest(name = "{0}")
    @MethodSource("operations")
    void platformOperation_platformAdmin_notRefused(Operation operation) {
        MvcTestResult result = call(operation, fixture.bearer(PLATFORM_ADMIN, null));

        assertThat(result.getResponse().getStatus())
                .as(operation.toString())
                .isNotIn(HttpStatus.UNAUTHORIZED.value(), HttpStatus.FORBIDDEN.value())
                .isLessThan(500);
    }

    private MvcTestResult call(Operation operation, String bearer) {
        var request = mvc.method(HttpMethod.valueOf(operation.method().toUpperCase()))
                .uri(OpenApiOperations.concretePath(operation));
        if (bearer != null) {
            request = request.header(HttpHeaders.AUTHORIZATION, bearer);
        }
        if (!operation.method().equals("get")) {
            request = request.contentType(MediaType.APPLICATION_JSON).content("{}");
        }
        return request.exchange();
    }
}
