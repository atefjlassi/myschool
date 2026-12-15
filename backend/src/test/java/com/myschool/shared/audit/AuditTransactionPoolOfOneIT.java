package com.myschool.shared.audit;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.web.ApiProblemException;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.TestPropertySource;

/**
 * F-004 AC-19 / AC-20 with a single pooled connection: failure events and {@code platform.access}
 * events are written outside the business transaction, so they never wait for a second connection.
 */
@TenantIsolationTest
@TestPropertySource(
        properties = {"spring.datasource.hikari.maximum-pool-size=1", "spring.datasource.hikari.connection-timeout=3000"
        })
@RequiredArgsConstructor
class AuditTransactionPoolOfOneIT {

    private final TenantFixture fixture;
    private final AuditLog auditLog;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-19
    @Test
    @Timeout(20)
    void guard_failureWithOneConnection_errorEventWritten() {
        assertThatThrownBy(() -> auditLog.guard(
                        AuditTransactionIT.TEMPLATE,
                        () -> fixture.asTenant(ORG_A, OWNER_A, () -> {
                            auditLog.record(AuditTransactionIT.TEMPLATE);
                            throw new ApiProblemException(HttpStatus.CONFLICT, "resource.conflict", "x");
                        })))
                .isInstanceOf(ApiProblemException.class);

        assertThat(fixture.auditRows())
                .singleElement()
                .satisfies(row -> assertThat(row).containsEntry("outcome", "error"));
    }

    // AC-20
    @Test
    @Timeout(20)
    void runAsPlatform_withOneConnection_startedAndOkWritten() {
        fixture.asPlatformAdmin("pool of one", () -> null);

        assertThat(fixture.auditRows("platform.access"))
                .extracting(row -> row.get("outcome"))
                .containsExactly("started", "ok");
    }
}
