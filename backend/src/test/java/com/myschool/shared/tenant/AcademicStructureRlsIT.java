package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-101 AC-12: RLS on every F-101 tenant table: native SQL as tenant A sees only A's rows, and writing a
 * row of tenant B from tenant A fails the {@code WITH CHECK}.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AcademicStructureRlsIT {

    private static final List<String> TABLES = List.of(
            "establishment",
            "academic_year",
            "term",
            "offered_level",
            "school_class",
            "school_service",
            "setup_progress");

    private final TenantFixture fixture;
    private final JdbcClient appJdbc;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        fixture.insertStructure(ORG_A, ESTABLISHMENT_A1);
        fixture.insertStructure(ORG_B, ESTABLISHMENT_B1);
    }

    // AC-12: native SELECT * as A returns only A
    @Test
    void select_asTenantA_onlyTenantARows() {
        for (String table : TABLES) {
            List<UUID> tenants = fixture.asTenant(
                    ORG_A,
                    OWNER_A,
                    () -> appJdbc.sql("SELECT DISTINCT tenant_id FROM " + table)
                            .query(UUID.class)
                            .list());
            assertThat(tenants).as(table).containsExactly(ORG_A);
        }
    }

    // AC-12: without a tenant nothing is visible
    @Test
    void select_withoutTenant_nothing() {
        for (String table : TABLES) {
            assertThat(fixture.withoutScope(() -> appJdbc.sql("SELECT count(*) FROM " + table)
                            .query(Long.class)
                            .single()))
                    .as(table)
                    .isZero();
        }
    }

    // AC-12: inserting a row of B while in A fails WITH CHECK (42501)
    @Test
    void insert_otherTenantRowFromTenantA_rejectedByWithCheck() {
        assertRejected("INSERT INTO establishment (tenant_id, name_fr, cycles)" + " VALUES ('" + ORG_B
                + "', 'Intrus', ARRAY['PRIMARY']::varchar[])");
        assertRejected("INSERT INTO school_service (tenant_id, establishment_id, type, name_fr)" + " VALUES ('" + ORG_B
                + "', '" + ESTABLISHMENT_B1 + "', 'CLUB', 'Intrus')");
        assertRejected("INSERT INTO setup_progress (tenant_id, step, completed_at)" + " VALUES ('" + ORG_B
                + "', 'ORGANIZATION', now())");
        assertRejected("INSERT INTO academic_year (tenant_id, establishment_id, label, start_date, end_date)"
                + " VALUES ('" + ORG_B + "', '" + ESTABLISHMENT_B1 + "', '2031-2032', DATE '2031-09-15',"
                + " DATE '2032-06-30')");
    }

    private void assertRejected(String sql) {
        assertThatThrownBy(() ->
                        fixture.asTenant(ORG_A, OWNER_A, () -> appJdbc.sql(sql).update()))
                .as(sql)
                .isInstanceOf(DataAccessException.class)
                .satisfies(
                        e -> assertThat(((SQLException) ((DataAccessException) e).getMostSpecificCause()).getSQLState())
                                .isEqualTo("42501"));
    }
}
