package com.myschool.identity.internal.domain;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.TestcontainersConfiguration;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * F-006 AC-5 (race): two {@code myschool_app} transactions, one in tenant A and one in tenant B, insert
 * memberships for the same account that together break ADR-0013 (fresh account, account with an existing
 * lock row, REVOKED -> ACTIVE reactivation). Both writes are issued before either commits (the second is
 * observed waiting on the per-user lock); exactly one commits.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AccountBindingConcurrencyIT {

    private static final Duration TIMEOUT = Duration.ofSeconds(20);

    private final TenantFixture fixture;
    private final PostgreSQLContainer postgres;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private UUID user;
    private final UUID priorMembership = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        fixture.reset();
        user = UUID.randomUUID();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO app_user (id, keycloak_sub, display_name) VALUES (?, ?, 'Race')")
                .params(user, "kc-race-" + user)
                .update());
    }

    @AfterEach
    void tearDown() {
        executor.shutdownNow();
        AccountBindingVerification.assertConsistent(fixture);
    }

    /** A write by one racing transaction, in its own tenant. */
    @FunctionalInterface
    private interface Write {
        void apply(AccountBindingConcurrencyIT test, Connection connection, UUID tenantId) throws SQLException;
    }

    private static Write insert(String role) {
        return (test, connection, tenantId) -> test.insert(connection, tenantId, role);
    }

    private static final Write REACTIVATE = (test, connection, tenantId) -> test.reactivate(connection);

    /**
     * Each write alone keeps ADR-0013; together they break it. {@code prior*} is the account's state before
     * the race (owner insert, so the {@code account_binding} lock row may already exist).
     */
    enum Scenario {
        FRESH_TEACHER_TEACHER(null, null, insert("TEACHER"), insert("TEACHER")),
        FRESH_TEACHER_PARENT(null, null, insert("TEACHER"), insert("PARENT")),
        FRESH_PARENT_TEACHER(null, null, insert("PARENT"), insert("TEACHER")),
        // lock row exists, account already in A (family): staff in A vs family in B
        EXISTING_PARENT_IN_A(ORG_A, "ACTIVE", insert("TEACHER"), insert("PARENT")),
        // lock row exists from a third organization C (revoked, so it binds nothing): staff in A vs staff in B.
        // An ACTIVE membership in C would make each staff write fail alone (no race left to test).
        EXISTING_REVOKED_IN_C(ORG_WITHOUT_MEMBERS, "REVOKED", insert("TEACHER"), insert("TEACHER")),
        // REVOKED -> ACTIVE reactivation of TEACHER @A vs a family insert in B
        REACTIVATION_IN_A(ORG_A, "REVOKED", REACTIVATE, insert("PARENT"));

        private final UUID priorTenant;
        private final String priorStatus;
        private final Write inA;
        private final Write inB;

        Scenario(UUID priorTenant, String priorStatus, Write inA, Write inB) {
            this.priorTenant = priorTenant;
            this.priorStatus = priorStatus;
            this.inA = inA;
            this.inB = inB;
        }
    }

    // AC-5, READ COMMITTED (the application default): the loser gets 23514 from the guard
    @ParameterizedTest
    @EnumSource(Scenario.class)
    void parallelWrites_readCommitted_exactlyOneCommits(Scenario scenario) throws Exception {
        long before = prepare(scenario);

        String loserState = race(Connection.TRANSACTION_READ_COMMITTED, scenario);

        assertThat(loserState).isEqualTo("23514");
        assertThat(activeMemberships()).isEqualTo(before + 1);
    }

    // AC-5, REPEATABLE READ variant: the loser gets 40001 (serialization failure on the lock row)
    @ParameterizedTest
    @EnumSource(Scenario.class)
    void parallelWrites_repeatableRead_exactlyOneCommits(Scenario scenario) throws Exception {
        long before = prepare(scenario);

        String loserState = race(Connection.TRANSACTION_REPEATABLE_READ, scenario);

        assertThat(loserState).isEqualTo("40001");
        assertThat(activeMemberships()).isEqualTo(before + 1);
    }

    /** Inserts the prior membership (owner, through the trigger); returns the active count before the race. */
    private long prepare(Scenario scenario) {
        if (scenario.priorTenant != null) {
            String role = scenario == Scenario.REACTIVATION_IN_A ? "TEACHER" : "PARENT";
            fixture.asOwner(() -> fixture.owner()
                    .sql("INSERT INTO membership (id, tenant_id, user_id, role, status) VALUES (?, ?, ?, ?, ?)")
                    .params(priorMembership, scenario.priorTenant, user, role, scenario.priorStatus)
                    .update());
        }
        return activeMemberships();
    }

    /** Returns the SQLState of the second transaction's failure (the first one commits). */
    private String race(int isolation, Scenario scenario) throws Exception {
        try (Connection first = appConnection(isolation, ORG_A);
                Connection second = appConnection(isolation, ORG_B)) {
            scenario.inA.apply(this, first, ORG_A);

            Future<String> secondOutcome = executor.submit(() -> {
                try {
                    scenario.inB.apply(this, second, ORG_B);
                    second.commit();
                    return "committed";
                } catch (SQLException e) {
                    second.rollback();
                    return e.getSQLState();
                }
            });
            awaitWaitingLock(secondOutcome);
            first.commit();

            return secondOutcome.get(TIMEOUT.toSeconds(), TimeUnit.SECONDS);
        }
    }

    private void reactivate(Connection connection) throws SQLException {
        try (PreparedStatement update =
                connection.prepareStatement("UPDATE membership SET status = 'ACTIVE' WHERE id = ?")) {
            update.setObject(1, priorMembership);
            assertThat(update.executeUpdate()).isEqualTo(1);
        }
    }

    private Connection appConnection(int isolation, UUID tenantId) throws SQLException {
        Connection connection = DriverManager.getConnection(
                postgres.getJdbcUrl(), TestcontainersConfiguration.APP_USER, TestcontainersConfiguration.APP_PASSWORD);
        connection.setAutoCommit(false);
        connection.setTransactionIsolation(isolation);
        try (PreparedStatement scope = connection.prepareStatement("SELECT set_config('app.tenant_id', ?, true)")) {
            scope.setString(1, tenantId.toString());
            scope.execute(); // also takes the REPEATABLE READ snapshot before either insert
        }
        return connection;
    }

    private void insert(Connection connection, UUID tenantId, String role) throws SQLException {
        try (PreparedStatement insert =
                connection.prepareStatement("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, ?)")) {
            insert.setObject(1, tenantId);
            insert.setObject(2, user);
            insert.setString(3, role);
            insert.executeUpdate();
        }
    }

    /** The second insert has been issued and is blocked on the first transaction's lock. */
    private void awaitWaitingLock(Future<String> secondOutcome) throws InterruptedException {
        Instant deadline = Instant.now().plus(TIMEOUT);
        while (Instant.now().isBefore(deadline)) {
            assertThat(secondOutcome)
                    .as("second insert must wait for the first")
                    .isNotDone();
            long waiting = fixture.owner()
                    .sql("SELECT count(*) FROM pg_locks WHERE NOT granted")
                    .query(Long.class)
                    .single();
            if (waiting > 0) {
                return;
            }
            Thread.sleep(20);
        }
        throw new AssertionError("second insert never waited on the per-user lock");
    }

    private long activeMemberships() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT count(*) FROM membership WHERE user_id = ? AND status = 'ACTIVE'")
                .param(user)
                .query(Long.class)
                .single());
    }
}
