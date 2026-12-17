package com.myschool.identity.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.TestcontainersConfiguration;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * F-006 design 2.5 / Gate 2 Q4: the guard migration on a database migrated to the previous version.
 * Violating memberships make it fail with the documented message (nothing applied); a clean dataset is
 * backfilled. Runs on a scratch database of the shared container.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AccountBindingMigrationIT {

    private static final String PREVIOUS_VERSION = "202612161020";
    private static final String ORG_A = "00000000-0000-7000-8000-0000000000aa";
    private static final String ORG_B = "00000000-0000-7000-8000-0000000000bb";
    private static final String TEACHER = "00000000-0000-7000-8000-000000000a01";
    private static final String PARENT = "00000000-0000-7000-8000-000000000a02";

    private final PostgreSQLContainer postgres;

    private String database;
    private JdbcClient superuser;
    private JdbcClient owner;

    @BeforeEach
    void createScratchDatabase() {
        database = "f006_migration_" + System.nanoTime();
        superuser = JdbcClient.create(
                new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword()));
        superuser
                .sql("CREATE DATABASE " + database + " OWNER " + TestcontainersConfiguration.OWNER_USER)
                .update();
        owner = JdbcClient.create(new DriverManagerDataSource(
                url(), TestcontainersConfiguration.OWNER_USER, TestcontainersConfiguration.OWNER_PASSWORD));
    }

    @AfterEach
    void dropScratchDatabase() {
        superuser.sql("DROP DATABASE IF EXISTS " + database + " WITH (FORCE)").update();
    }

    // Gate 2 Q4: a staff account in two organizations -> the migration fails with the documented message
    @Test
    void migrate_violatingMemberships_failsWithMessage_nothingApplied() {
        flyway(PREVIOUS_VERSION).migrate();
        seed();
        insertMembership(ORG_B, TEACHER, "TEACHER");

        assertThatThrownBy(() -> flyway(null).migrate())
                .isInstanceOf(FlywayException.class)
                .hasMessageContaining("F-006: 1 account(s) break ADR-0013")
                .hasMessageContaining(TEACHER)
                .hasMessageContaining("docker compose down -v");

        assertThat(owner.sql("SELECT to_regclass('public.account_binding') IS NULL")
                        .query(Boolean.class)
                        .single())
                .isTrue();
    }

    // design 2.5: a clean dataset is backfilled (staff and family counts per organization, staff tenant)
    @Test
    void migrate_cleanData_backfilled() {
        flyway(PREVIOUS_VERSION).migrate();
        seed();
        insertMembership(ORG_B, PARENT, "PARENT");
        insertMembership(ORG_A, TEACHER, "PARENT");

        flyway(null).migrate();

        List<String> tenants = owner.sql(
                        "SELECT user_id || ':' || tenant_id || ':' || staff_count || ':' || family_count"
                                + " FROM account_binding_tenant ORDER BY 1")
                .query(String.class)
                .list();
        assertThat(tenants)
                .containsExactly(
                        TEACHER + ":" + ORG_A + ":1:1", PARENT + ":" + ORG_A + ":0:1", PARENT + ":" + ORG_B + ":0:1");
        Map<String, String> headers = owner
                .sql("SELECT user_id::text, tenant_count || ':' || coalesce("
                        + "staff_tenant_id::text, '-') FROM account_binding")
                .query((rs, n) -> Map.entry(rs.getString(1), rs.getString(2)))
                .list()
                .stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        assertThat(headers).containsOnly(Map.entry(TEACHER, "1:" + ORG_A), Map.entry(PARENT, "2:-"));
    }

    /** Teacher (TEACHER @A) and parent (PARENT @A), inserted as the owner with the RLS bypass. */
    private void seed() {
        inOwnerScript("INSERT INTO organization (id, slug, legal_name_fr, status, phone, plan_max_students,"
                + " plan_expires_on) VALUES ('" + ORG_A + "', 'org-a', 'A', 'ACTIVE', '+21671000000', 10,"
                + " DATE '2027-09-30'), ('" + ORG_B + "', 'org-b', 'B', 'ACTIVE', '+21671000000', 10,"
                + " DATE '2027-09-30')");
        inOwnerScript("INSERT INTO app_user (id, keycloak_sub, display_name) VALUES ('" + TEACHER
                + "', 'kc-t', 'T'), ('" + PARENT + "', 'kc-p', 'P')");
        insertMembership(ORG_A, TEACHER, "TEACHER");
        insertMembership(ORG_A, PARENT, "PARENT");
    }

    private void insertMembership(String tenantId, String userId, String role) {
        inOwnerScript("INSERT INTO membership (tenant_id, user_id, role) VALUES ('" + tenantId + "', '" + userId
                + "', '" + role + "')");
    }

    /** FORCE RLS applies to the owner too: transaction-local bypass inside one DO block. */
    private void inOwnerScript(String sql) {
        owner.sql("DO $$ BEGIN PERFORM set_config('app.platform', 'on', true); " + sql + "; END $$")
                .update();
    }

    private Flyway flyway(String target) {
        var configuration = Flyway.configure()
                .dataSource(url(), TestcontainersConfiguration.OWNER_USER, TestcontainersConfiguration.OWNER_PASSWORD)
                .locations("classpath:db/migration")
                .placeholders(Map.of("app_role", TestcontainersConfiguration.APP_USER));
        if (target != null) {
            configuration.target(target);
        }
        return configuration.load();
    }

    private String url() {
        return postgres.getJdbcUrl()
                .replaceFirst("/" + TestcontainersConfiguration.DATABASE + "(\\?|$)", "/" + database + "$1");
    }
}
