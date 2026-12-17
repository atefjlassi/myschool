package com.myschool.identity.internal.domain;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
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
import org.junit.jupiter.params.provider.CsvSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * F-006 AC-5 (race): two {@code myschool_app} transactions, one in tenant A and one in tenant B, insert
 * memberships for the same fresh account that together break ADR-0013. Both inserts are issued before
 * either commits (the second is observed waiting on the per-user lock); exactly one commits.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AccountBindingConcurrencyIT {

    private static final Duration TIMEOUT = Duration.ofSeconds(20);

    private final TenantFixture fixture;
    private final PostgreSQLContainer postgres;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private UUID user;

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

    // AC-5, READ COMMITTED (the application default): the loser gets 23514 from the guard
    @ParameterizedTest
    @CsvSource({"TEACHER,TEACHER", "TEACHER,PARENT", "PARENT,TEACHER"})
    void parallelInserts_readCommitted_exactlyOneCommits(String roleInA, String roleInB) throws Exception {
        String loserState = race(Connection.TRANSACTION_READ_COMMITTED, roleInA, roleInB);

        assertThat(loserState).isEqualTo("23514");
        assertThat(activeMemberships()).isEqualTo(1);
    }

    // AC-5, REPEATABLE READ variant: the loser gets 40001 (serialization failure on the lock row)
    @ParameterizedTest
    @CsvSource({"TEACHER,TEACHER", "TEACHER,PARENT"})
    void parallelInserts_repeatableRead_exactlyOneCommits(String roleInA, String roleInB) throws Exception {
        String loserState = race(Connection.TRANSACTION_REPEATABLE_READ, roleInA, roleInB);

        assertThat(loserState).isEqualTo("40001");
        assertThat(activeMemberships()).isEqualTo(1);
    }

    /** Returns the SQLState of the second transaction's failure (the first one commits). */
    private String race(int isolation, String roleInA, String roleInB) throws Exception {
        try (Connection first = appConnection(isolation, ORG_A);
                Connection second = appConnection(isolation, ORG_B)) {
            insert(first, ORG_A, roleInA);

            Future<String> secondOutcome = executor.submit(() -> {
                try {
                    insert(second, ORG_B, roleInB);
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
