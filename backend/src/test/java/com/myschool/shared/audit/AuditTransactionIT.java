package com.myschool.shared.audit;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.web.ApiProblemException;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantTestSupport;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.IllegalTransactionStateException;

/**
 * F-004 AC-19: {@code record} joins the business transaction (rolled back with it), {@code guard}
 * writes the {@code error}/{@code denied} event after the rollback so it survives.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AuditTransactionIT {

    static final AuditEntry TEMPLATE = AuditEntry.builder("organization.updated")
            .tenantId(ORG_A)
            .target("ORGANIZATION", ORG_A)
            .build();

    private final TenantFixture fixture;
    private final AuditLog auditLog;
    private final JdbcClient jdbcClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    @AfterEach
    void tearDown() {
        TenantTestSupport.clear();
    }

    // AC-19: a missing transaction is a bug, not a silent loss
    @Test
    void record_withoutTransaction_throws() {
        assertThatThrownBy(() -> auditLog.record(TEMPLATE)).isInstanceOf(IllegalTransactionStateException.class);
        assertThat(fixture.auditRows()).isEmpty();
    }

    // AC-19: same transaction: the ok row disappears with the rolled-back business change
    @Test
    void record_businessRollback_rowRolledBackToo() {
        assertThatThrownBy(() -> fixture.asTenant(ORG_A, OWNER_A, () -> {
                    jdbcClient
                            .sql("UPDATE membership SET status = 'REVOKED' WHERE user_id = ?")
                            .param(OWNER_A.id())
                            .update();
                    auditLog.record(TEMPLATE);
                    throw new IllegalStateException("business failure");
                }))
                .isInstanceOf(IllegalStateException.class);

        assertThat(fixture.auditRows()).isEmpty();
        assertThat(activeMemberships()).isEqualTo(1);
    }

    // AC-19: success commits both the change and its ok event
    @Test
    void guard_success_okEventCommittedWithChange() {
        auditLog.guard(
                TEMPLATE,
                () -> fixture.asTenant(ORG_A, OWNER_A, () -> {
                    auditLog.record(TEMPLATE);
                    return null;
                }));

        assertThat(fixture.auditRows())
                .singleElement()
                .satisfies(row -> assertThat(row).containsEntry("outcome", "ok"));
    }

    // AC-19: failed action -> no ok row, an error row with the problem code that survives the rollback
    @Test
    void guard_failure_errorEventSurvivesRollback() {
        assertThatThrownBy(() -> auditLog.guard(
                        TEMPLATE,
                        () -> fixture.asTenant(ORG_A, OWNER_A, () -> {
                            jdbcClient
                                    .sql("UPDATE membership SET status = 'REVOKED' WHERE user_id = ?")
                                    .param(OWNER_A.id())
                                    .update();
                            auditLog.record(TEMPLATE);
                            throw new ApiProblemException(HttpStatus.CONFLICT, "organization.invalidTransition", "x");
                        })))
                .isInstanceOf(ApiProblemException.class);

        assertThat(fixture.auditRows())
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "error")
                        .containsEntry("error_code", "organization.invalidTransition")
                        .containsEntry("tenant_id", ORG_A));
        assertThat(activeMemberships()).isEqualTo(1);
    }

    // AC-19: denied
    @Test
    void guard_accessDenied_deniedEvent() {
        assertThatThrownBy(() -> auditLog.guard(TEMPLATE, () -> {
                    throw new AccessDeniedException("no");
                }))
                .isInstanceOf(AccessDeniedException.class);

        assertThat(fixture.auditRows())
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "denied")
                        .containsEntry("error_code", "auth.forbidden"));
    }

    private long activeMemberships() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT count(*) FROM membership WHERE user_id = ? AND status = 'ACTIVE'")
                .param(OWNER_A.id())
                .query(Long.class)
                .single());
    }
}
