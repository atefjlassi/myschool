package com.myschool.shared.tenant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.TestcontainersConfiguration;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/** AC-3 / ADR-0009: the app connects as a role that owns nothing and cannot bypass RLS. */
@TenantIsolationTest
@RequiredArgsConstructor
class DatabaseRolesIT {

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;

    // AC-3
    @Test
    void appDataSource_currentUser_isAppRole() {
        assertThat(jdbcClient.sql("SELECT current_user").query(String.class).single())
                .isEqualTo(TestcontainersConfiguration.APP_USER);
    }

    // AC-3
    @Test
    void roles_attributes_noSuperuserNoBypassRls() {
        List<Map<String, Object>> roles = fixture.owner()
                .sql("SELECT rolname, rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname IN (?, ?)")
                .params(TestcontainersConfiguration.APP_USER, TestcontainersConfiguration.OWNER_USER)
                .query()
                .listOfRows();

        assertThat(roles).hasSize(2).allSatisfy(role -> {
            assertThat(role).containsEntry("rolsuper", false);
            assertThat(role).containsEntry("rolbypassrls", false);
            assertThat(role).containsEntry("rolcreaterole", false);
        });
    }

    // AC-3: the app role owns no table; Flyway's owner role owns them all
    @Test
    void tables_owner_isOwnerRoleNotAppRole() {
        List<String> owners = fixture.owner()
                .sql("SELECT DISTINCT tableowner FROM pg_tables WHERE schemaname = 'public'")
                .query(String.class)
                .list();

        assertThat(owners).containsExactly(TestcontainersConfiguration.OWNER_USER);
    }

    // AC-3 / ADR-0009: flyway_schema_history is not granted to the app
    @Test
    void flywaySchemaHistory_asAppRole_permissionDenied() {
        assertThatThrownBy(() -> jdbcClient
                        .sql("SELECT count(*) FROM flyway_schema_history")
                        .query(Long.class)
                        .single())
                .isInstanceOf(DataAccessException.class)
                .rootCause()
                .hasMessageContaining("permission denied");
    }

    // AC-3: the app cannot switch RLS off or change the schema
    @Test
    void ddl_asAppRole_rejected() {
        assertThatThrownBy(() -> jdbcClient
                        .sql("ALTER TABLE membership DISABLE ROW LEVEL SECURITY")
                        .update())
                .isInstanceOf(DataAccessException.class)
                .rootCause()
                .hasMessageContaining("must be owner");
        assertThatThrownBy(
                        () -> jdbcClient.sql("CREATE TABLE app_probe (id int)").update())
                .isInstanceOf(DataAccessException.class)
                .rootCause()
                .hasMessageContaining("permission denied");
    }
}
