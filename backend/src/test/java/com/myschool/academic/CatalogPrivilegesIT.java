package com.myschool.academic;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/** F-101 AC-12 / design 2.1: the catalog is read-only for the application role. */
@TenantIsolationTest
@RequiredArgsConstructor
class CatalogPrivilegesIT {

    private static final List<String> TABLES = List.of(
            "catalog_release",
            "catalog_cycle",
            "catalog_level",
            "catalog_section",
            "catalog_level_section",
            "catalog_school_year",
            "catalog_school_term",
            "catalog_subject",
            "catalog_level_subject");

    private final TenantFixture fixture;
    private final JdbcClient appJdbc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-12: SELECT allowed, no tenant needed (global data)
    @Test
    void appRole_select_allowed() {
        for (String table : TABLES) {
            assertThat(appJdbc.sql("SELECT count(*) FROM " + table)
                            .query(Long.class)
                            .single())
                    .as(table)
                    .isPositive();
        }
    }

    // AC-12: INSERT / UPDATE / DELETE refused with 42501 (insufficient_privilege)
    @Test
    void appRole_writes_insufficientPrivilege() {
        assertInsufficientPrivilege(
                "INSERT INTO catalog_release (version, released_on, description) VALUES (99, current_date, 'x')");
        assertInsufficientPrivilege("UPDATE catalog_level SET label_fr = 'x'");
        assertInsufficientPrivilege("DELETE FROM catalog_level_section");
        assertInsufficientPrivilege("UPDATE catalog_cycle SET label_ar = 'x'");
        assertInsufficientPrivilege("DELETE FROM catalog_section");
        assertInsufficientPrivilege("UPDATE catalog_school_year SET end_date = end_date");
        assertInsufficientPrivilege("DELETE FROM catalog_school_term");
        assertInsufficientPrivilege("UPDATE catalog_subject SET label_fr = 'x'");
        assertInsufficientPrivilege("UPDATE catalog_level_subject SET coefficient = 1");
    }

    private void assertInsufficientPrivilege(String sql) {
        assertThatThrownBy(() -> appJdbc.sql(sql).update())
                .as(sql)
                .isInstanceOf(DataAccessException.class)
                .satisfies(
                        e -> assertThat(((SQLException) ((DataAccessException) e).getMostSpecificCause()).getSQLState())
                                .isEqualTo("42501"));
    }
}
