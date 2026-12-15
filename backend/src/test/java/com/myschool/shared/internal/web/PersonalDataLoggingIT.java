package com.myschool.shared.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.FailureProbeController;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** No PII in logs (CLAUDE.md non-negotiable 6): a constraint violation on a row with personal data. */
@TenantIsolationTest
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class PersonalDataLoggingIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    @Test
    void unhandledConstraintViolation_rowWithPersonalData_logsNeitherEmailNorName(CapturedOutput output) {
        assertProblem(
                mvc.post()
                        .uri(FailureProbeController.PATH)
                        .param("email", OWNER_B.email())
                        .param("displayName", OWNER_B.displayName())
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A))
                        .exchange(),
                HttpStatus.INTERNAL_SERVER_ERROR,
                "server.error");

        assertThat(output.getOut() + output.getErr())
                .contains("Unhandled exception")
                .contains("DataIntegrityViolationException")
                .doesNotContain(OWNER_B.email())
                .doesNotContain(OWNER_B.displayName());
    }
}
