package com.myschool.shared.tenant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.TestcontainersConfiguration;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * F-006 AC-5 (isolation) / design 2.2-2.3: the binding tables do not widen what {@code myschool_app} can
 * read across tenants. No privilege, RLS without policy, trigger functions not executable; the definer
 * functions are owned by the Flyway user with a pinned {@code search_path}; the pre-check returns only a
 * boolean.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AccountBindingPrivilegesIT {

    private static final String APP = TestcontainersConfiguration.APP_USER;
    private static final List<String> TABLES = List.of("account_binding", "account_binding_tenant");

    private final TenantFixture fixture;
    private final PostgreSQLContainer postgres;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-5: direct access by the app role -> 42501, even under platform scope
    @ParameterizedTest
    @ValueSource(
            strings = {
                "SELECT * FROM account_binding",
                "SELECT * FROM account_binding_tenant",
                "INSERT INTO account_binding (user_id) VALUES ('00000000-0000-7000-8000-000000000201')",
                "INSERT INTO account_binding_tenant (user_id, tenant_id, staff_count, family_count)"
                        + " VALUES ('00000000-0000-7000-8000-000000000201', '00000000-0000-7000-8000-00000000000b', 1, 0)",
                "UPDATE account_binding SET tenant_count = 0",
                "DELETE FROM account_binding",
                "DELETE FROM account_binding_tenant",
                "TRUNCATE account_binding_tenant"
            })
    void appRole_directAccess_42501(String sql) {
        assertThatThrownBy(() -> asApp(sql))
                .isInstanceOf(SQLException.class)
                .satisfies(e -> assertThat(((SQLException) e).getSQLState()).isEqualTo("42501"));
    }

    @Test
    void appRole_noTablePrivilege() {
        for (String table : TABLES) {
            for (String privilege : List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES")) {
                assertThat(fixture.owner()
                                .sql("SELECT has_table_privilege(?, ?, ?)")
                                .params(APP, "public." + table, privilege)
                                .query(Boolean.class)
                                .single())
                        .as(table + " " + privilege)
                        .isFalse();
            }
        }
    }

    // design 2.2: RLS enabled (second barrier), not forced, no policy
    @Test
    void bindingTables_rlsEnabledNotForcedNoPolicy() {
        for (String table : TABLES) {
            assertThat(fixture.owner()
                            .sql("SELECT relrowsecurity, relforcerowsecurity FROM pg_class"
                                    + " WHERE relname = ? AND relnamespace = 'public'::regnamespace")
                            .param(table)
                            .query()
                            .singleRow())
                    .as(table)
                    .containsEntry("relrowsecurity", true)
                    .containsEntry("relforcerowsecurity", false);
            assertThat(fixture.owner()
                            .sql("SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = ?")
                            .param(table)
                            .query(Long.class)
                            .single())
                    .as(table)
                    .isZero();
        }
    }

    // design 2.3: trigger functions are not executable by the app role; the pre-check is
    @Test
    void functions_executePrivileges() {
        Map<String, Boolean> expected = Map.of(
                "account_binding_apply()", false,
                "membership_identity_immutable()", false,
                "account_binding_truncate()", false,
                "account_binding_allows(uuid, uuid, text)", true);
        expected.forEach((function, executable) -> assertThat(fixture.owner()
                        .sql("SELECT has_function_privilege(?, ?, 'EXECUTE')")
                        .params(APP, "public." + function)
                        .query(Boolean.class)
                        .single())
                .as(function)
                .isEqualTo(executable));
    }

    // design 2.3: definer functions: owned by the Flyway user, search_path pinned; allows returns boolean
    @Test
    void definerFunctions_ownedByFlywayUser_searchPathPinned() {
        List<Map<String, Object>> functions = fixture.owner()
                .sql("SELECT p.proname, p.prosecdef, pg_get_userbyid(p.proowner) AS owner,"
                        + " array_to_string(p.proconfig, ',') AS config, p.prorettype::regtype::text AS returns"
                        + " FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN"
                        + " ('account_binding_apply', 'account_binding_truncate', 'account_binding_allows')"
                        + " ORDER BY p.proname")
                .query()
                .listOfRows();

        assertThat(functions).hasSize(3).allSatisfy(function -> {
            assertThat(function).containsEntry("prosecdef", true);
            assertThat(function).containsEntry("owner", TestcontainersConfiguration.OWNER_USER);
            assertThat((String) function.get("config")).startsWith("search_path=pg_catalog, public, pg_temp");
        });
        assertThat(functions.get(0))
                .containsEntry("proname", "account_binding_allows")
                .containsEntry("returns", "boolean");
    }

    // design 2.3.4: the app role may call the pre-check; it answers one boolean column, nothing else
    @Test
    void allows_appRole_returnsSingleBoolean() throws SQLException {
        try (Connection connection = appConnection();
                Statement statement = connection.createStatement();
                ResultSet rs = statement.executeQuery(
                        "SELECT account_binding_allows("
                                + "'00000000-0000-7000-8000-000000000206', '00000000-0000-7000-8000-00000000000b', 'PARENT')")) {
            assertThat(rs.getMetaData().getColumnCount()).isEqualTo(1);
            assertThat(rs.next()).isTrue();
            assertThat(rs.getObject(1)).isEqualTo(Boolean.FALSE);
        }
    }

    private void asApp(String sql) throws SQLException {
        try (Connection connection = appConnection();
                Statement statement = connection.createStatement()) {
            statement.execute("SELECT set_config('app.platform', 'on', false)");
            statement.execute(sql);
        }
    }

    private Connection appConnection() throws SQLException {
        return DriverManager.getConnection(
                postgres.getJdbcUrl(), TestcontainersConfiguration.APP_USER, TestcontainersConfiguration.APP_PASSWORD);
    }
}
