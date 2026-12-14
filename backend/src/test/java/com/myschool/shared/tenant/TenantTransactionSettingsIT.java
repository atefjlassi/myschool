package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantTestSupport;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * AC-3 / ADR-0009: {@code app.*} settings are transaction-local. With a pool of ONE connection, every
 * statement reuses the connection of the previous transaction, so a leaked value would be visible.
 */
@TenantIsolationTest
@TestPropertySource(properties = "spring.datasource.hikari.maximum-pool-size=1")
@RequiredArgsConstructor
class TenantTransactionSettingsIT {

    private static final String SETTINGS = "SELECT coalesce(current_setting('app.tenant_id', true), '')"
            + " || '|' || coalesce(current_setting('app.user_id', true), '')"
            + " || '|' || coalesce(current_setting('app.platform', true), '')";

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;
    private final PlatformTransactionManager transactionManager;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    @AfterEach
    void tearDown() {
        TenantTestSupport.clear();
    }

    // AC-3: set at the start of the transaction
    @Test
    void insideTransaction_tenantScope_settingsVisible() {
        String settings = fixture.asTenant(ORG_A, OWNER_A, this::settings);

        assertThat(settings).isEqualTo(ORG_A + "|" + OWNER_A.id() + "|");
    }

    // AC-3: also in read-only transactions
    @Test
    void readOnlyTransaction_tenantScope_settingsVisible() {
        TenantTestSupport.bind(TenantScope.tenant(OWNER_A.id(), ORG_A));
        TransactionTemplate readOnly = new TransactionTemplate(transactionManager);
        readOnly.setReadOnly(true);

        String settings = readOnly.execute(status -> settings());

        assertThat(settings).startsWith(ORG_A.toString());
    }

    // AC-3: PostgreSQL resets is_local values at COMMIT, before the connection returns to the pool
    @Test
    void afterCommit_sameConnection_settingsEmpty() {
        fixture.asTenant(ORG_A, OWNER_A, this::settings);

        assertThat(settings()).isEqualTo("||");
    }

    // AC-3: ... and at ROLLBACK
    @Test
    void afterRollback_sameConnection_settingsEmpty() {
        TenantTestSupport.bind(TenantScope.tenant(OWNER_A.id(), ORG_A));
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            assertThat(settings()).startsWith(ORG_A.toString());
            status.setRollbackOnly();
        });
        TenantTestSupport.clear();

        assertThat(settings()).isEqualTo("||");
    }

    // AC-3: SQL outside a transaction gets no settings and sees nothing (fail closed), even with a scope bound
    @Test
    void outsideTransaction_scopeBound_seesNoRows() {
        TenantTestSupport.bind(TenantScope.tenant(OWNER_A.id(), ORG_A));

        assertThat(jdbcClient
                        .sql("SELECT count(*) FROM membership")
                        .query(Long.class)
                        .single())
                .isZero();
    }

    private String settings() {
        return jdbcClient.sql(SETTINGS).query(String.class).single();
    }
}
