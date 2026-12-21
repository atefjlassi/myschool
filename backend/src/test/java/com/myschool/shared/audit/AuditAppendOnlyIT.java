package com.myschool.shared.audit;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-004 AC-18: {@code audit_event} is append-only. The application role can INSERT (from any scope)
 * and SELECT (platform scope only) but never UPDATE/DELETE/TRUNCATE ({@code 42501}); the trigger also
 * stops the owner role.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AuditAppendOnlyIT {

    private static final String INSUFFICIENT_PRIVILEGE = "42501";

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;
    private final AuditLog auditLog;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.asTenant(ORG_A, OWNER_A, () -> {
            auditLog.record(AuditEntry.builder("organization.updated")
                    .tenantId(ORG_A)
                    .target("ORGANIZATION", ORG_A)
                    .build());
            return null;
        });
    }

    // AC-18: app role UPDATE -> 42501 (privilege revoked)
    @Test
    void update_asAppRole_insufficientPrivilege() {
        Throwable failure = catchThrowable(() -> fixture.asPlatformAdmin(
                "audit tamper test",
                () -> jdbcClient
                        .sql("UPDATE audit_event SET outcome = 'denied'")
                        .update()));

        assertThat(sqlState(failure)).isEqualTo(INSUFFICIENT_PRIVILEGE);
    }

    // AC-18: app role DELETE -> 42501
    @Test
    void delete_asAppRole_insufficientPrivilege() {
        Throwable failure = catchThrowable(() -> fixture.asPlatformAdmin(
                "audit tamper test",
                () -> jdbcClient.sql("DELETE FROM audit_event").update()));

        assertThat(sqlState(failure)).isEqualTo(INSUFFICIENT_PRIVILEGE);
    }

    // AC-18: app role TRUNCATE -> 42501
    @Test
    void truncate_asAppRole_insufficientPrivilege() {
        Throwable failure = catchThrowable(() -> fixture.asPlatformAdmin(
                "audit tamper test",
                () -> jdbcClient.sql("TRUNCATE audit_event").update()));

        assertThat(sqlState(failure)).isEqualTo(INSUFFICIENT_PRIVILEGE);
    }

    // AC-18: the owner role is stopped twice: FORCE RLS has no UPDATE/DELETE policy (0 rows), and the
    // immutability trigger raises 42501 even when row-level security is lifted (rolled back afterwards)
    @Test
    void updateAndDelete_asOwner_noRowsUnderRls_triggerRaisesWithoutRls() {
        int updated = fixture.asOwner(() ->
                fixture.owner().sql("UPDATE audit_event SET outcome = 'denied'").update());
        int deleted = fixture.asOwner(
                () -> fixture.owner().sql("DELETE FROM audit_event").update());
        Throwable update = catchThrowable(() -> fixture.asOwner(() -> {
            fixture.owner()
                    .sql("ALTER TABLE audit_event NO FORCE ROW LEVEL SECURITY")
                    .update();
            return fixture.owner()
                    .sql("UPDATE audit_event SET outcome = 'denied'")
                    .update();
        }));
        Throwable delete = catchThrowable(() -> fixture.asOwner(() -> {
            fixture.owner()
                    .sql("ALTER TABLE audit_event NO FORCE ROW LEVEL SECURITY")
                    .update();
            return fixture.owner().sql("DELETE FROM audit_event").update();
        }));

        assertThat(updated).isZero();
        assertThat(deleted).isZero();
        assertThat(sqlState(update)).isEqualTo(INSUFFICIENT_PRIVILEGE);
        assertThat(update).hasStackTraceContaining("append-only");
        assertThat(sqlState(delete)).isEqualTo(INSUFFICIENT_PRIVILEGE);
        assertThat(fixture.auditRows())
                .hasSize(1)
                .allSatisfy(row -> assertThat(row).containsEntry("outcome", "ok"));
        assertThat(fixture.owner()
                        .sql("SELECT relforcerowsecurity FROM pg_class WHERE relname = 'audit_event'")
                        .query(Boolean.class)
                        .single())
                .isTrue();
    }

    // AC-18 / AC-21: INSERT works from a tenant scope; SELECT under platform scope. F-102 (ADR-0010
    // amendment, audit_tenant_read): a tenant reads its own non-platform rows, another tenant or no scope
    // reads nothing
    @Test
    void select_ownTenantSeesOwnRows_otherTenantNothing_platformScopeSeesRows() {
        long inTenant = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> jdbcClient
                        .sql("SELECT count(*) FROM audit_event")
                        .query(Long.class)
                        .single());
        long otherTenant = fixture.asTenant(
                ORG_B,
                OWNER_B,
                () -> jdbcClient
                        .sql("SELECT count(*) FROM audit_event")
                        .query(Long.class)
                        .single());
        long withoutScope = fixture.withoutScope(() -> jdbcClient
                .sql("SELECT count(*) FROM audit_event")
                .query(Long.class)
                .single());
        long asPlatform = fixture.asPlatformAdmin(
                "audit read test",
                () -> jdbcClient
                        .sql("SELECT count(*) FROM audit_event WHERE action = 'organization.updated'")
                        .query(Long.class)
                        .single());

        assertThat(inTenant).isEqualTo(1);
        assertThat(otherTenant).isZero();
        assertThat(withoutScope).isZero();
        assertThat(asPlatform).isEqualTo(1);
        assertThat(fixture.auditRows("organization.updated").getFirst().get("id"))
                .isInstanceOfSatisfying(
                        UUID.class, id -> assertThat(id.version()).isEqualTo(7));
    }

    private static String sqlState(Throwable failure) {
        for (Throwable t = failure; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql) {
                return sql.getSQLState();
            }
        }
        return null;
    }
}
