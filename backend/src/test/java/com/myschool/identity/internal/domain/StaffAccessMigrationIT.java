package com.myschool.identity.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.TestcontainersConfiguration;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** F-107: the migration on a database that already has invitations, in a scratch database of the shared container. */
@TenantIsolationTest
@RequiredArgsConstructor
class StaffAccessMigrationIT {

    private static final String PREVIOUS_VERSION = "202612291200";
    private static final String ORG = "00000000-0000-7000-8000-0000000000aa";
    private static final String ADMIN = "00000000-0000-7000-8000-000000000a01";

    private final PostgreSQLContainer postgres;

    private String database;
    private JdbcClient superuser;

    @BeforeEach
    void createScratchDatabase() {
        database = "f107_migration_" + System.nanoTime();
        superuser = client(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        superuser
                .sql("CREATE DATABASE " + database + " OWNER " + TestcontainersConfiguration.OWNER_USER)
                .update();
    }

    @AfterEach
    void dropScratchDatabase() {
        superuser.sql("DROP DATABASE IF EXISTS " + database + " WITH (FORCE)").update();
    }

    // Design "Tables": sent_by is filled from created_by, although FORCE RLS hides the rows from the owner
    @Test
    void migrate_existingInvitations_senderFilled() {
        flyway(PREVIOUS_VERSION).migrate();
        JdbcClient owner =
                client(url(), TestcontainersConfiguration.OWNER_USER, TestcontainersConfiguration.OWNER_PASSWORD);
        owner.sql("DO $$ BEGIN PERFORM set_config('app.platform', 'on', true);"
                        + " INSERT INTO organization (id, slug, legal_name_fr, status, phone, plan_max_students,"
                        + " plan_expires_on) VALUES ('" + ORG + "', 'org-a', 'A', 'ACTIVE', '+21671000000', 10,"
                        + " DATE '2027-09-30');"
                        + " INSERT INTO invitation (tenant_id, email, role, language, token_hash, expires_at,"
                        + " last_sent_at, created_by) VALUES"
                        + " ('" + ORG + "', 'a@example.tn', 'OWNER', 'fr', repeat('a', 64), now(), now(), '" + ADMIN
                        + "'), ('" + ORG + "', 'b@example.tn', 'OWNER', 'fr', repeat('b', 64), now(), now(), NULL);"
                        + " END $$")
                .update();

        flyway("202612301100").migrate();

        List<String> senders = client(url(), postgres.getUsername(), postgres.getPassword())
                .sql("SELECT email || ' ' || coalesce(sent_by::text, '-') FROM invitation ORDER BY email")
                .query(String.class)
                .list();
        assertThat(senders).containsExactly("a@example.tn " + ADMIN, "b@example.tn -");
    }

    private Flyway flyway(String target) {
        return Flyway.configure()
                .dataSource(url(), TestcontainersConfiguration.OWNER_USER, TestcontainersConfiguration.OWNER_PASSWORD)
                .locations("classpath:db/migration")
                .placeholders(Map.of("app_role", TestcontainersConfiguration.APP_USER))
                .target(target)
                .load();
    }

    private static JdbcClient client(String url, String user, String password) {
        return JdbcClient.create(new DriverManagerDataSource(url, user, password));
    }

    private String url() {
        return postgres.getJdbcUrl()
                .replaceFirst("/" + TestcontainersConfiguration.DATABASE + "(\\?|$)", "/" + database + "$1");
    }
}
