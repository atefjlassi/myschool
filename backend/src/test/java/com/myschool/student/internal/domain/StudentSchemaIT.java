package com.myschool.student.internal.domain;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-102 design 3.2-3.3 database rules, run as the <b>app role under RLS</b> in tenant A ({@code
 * fixture.asTenant}): the deferred constraint trigger {@code student_family_invariants} (1-4 guardians,
 * exactly one primary; [VERIFY] design 14.4: SECURITY INVOKER sees the tenant's rows under RLS), the primary
 * guardian phone CHECK, phone and matricule uniqueness, the name CHECKs (AC-3, AC-5, AC-9, AC-13..AC-16,
 * AC-26).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentSchemaIT {

    private static final String CHECK_VIOLATION = "23514";
    private static final String UNIQUE_VIOLATION = "23505";

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
    }

    // AC-1/AC-2: a family with 1..4 guardians and exactly one primary commits (trigger passes under RLS)
    @Test
    void family_oneToFourGuardiansOnePrimary_commits() {
        UUID family = UUID.randomUUID();
        inTenantA(() -> {
            insertFamily(family);
            insertGuardian(family, true, StudentTestData.nextPhone());
            insertGuardian(family, false, null);
            insertGuardian(family, false, StudentTestData.nextPhone());
            insertGuardian(family, false, null);
        });

        assertThat(countAsOwner("SELECT count(*) FROM guardian WHERE family_id = ?", family))
                .isEqualTo(4);
    }

    // design 3.2: a family without guardian is rejected at commit (ck_family_guardians)
    @Test
    void family_noGuardian_rejectedAtCommit() {
        UUID family = UUID.randomUUID();

        assertSqlState(() -> inTenantA(() -> insertFamily(family)), CHECK_VIOLATION, "ck_family_guardians");
        assertThat(countAsOwner("SELECT count(*) FROM family WHERE id = ?", family))
                .isZero();
    }

    // AC-13: a fifth guardian is rejected at commit
    @Test
    void family_fiveGuardians_rejectedAtCommit() {
        UUID family = UUID.randomUUID();

        assertSqlState(
                () -> inTenantA(() -> {
                    insertFamily(family);
                    insertGuardian(family, true, StudentTestData.nextPhone());
                    for (int i = 0; i < 4; i++) {
                        insertGuardian(family, false, null);
                    }
                }),
                CHECK_VIOLATION,
                "ck_family_guardians");
    }

    // AC-2: exactly one primary: none -> rejected at commit, two -> partial unique index at insert
    @Test
    void family_zeroOrTwoPrimaries_rejected() {
        UUID none = UUID.randomUUID();
        assertSqlState(
                () -> inTenantA(() -> {
                    insertFamily(none);
                    insertGuardian(none, false, StudentTestData.nextPhone());
                }),
                CHECK_VIOLATION,
                "ck_family_guardians");

        UUID two = UUID.randomUUID();
        assertSqlState(
                () -> inTenantA(() -> {
                    insertFamily(two);
                    insertGuardian(two, true, StudentTestData.nextPhone());
                    insertGuardian(two, true, StudentTestData.nextPhone());
                }),
                UNIQUE_VIOLATION,
                "uq_guardian_family_primary");
    }

    // F-109 decision 2: the database accepts a primary guardian without a phone; the service requires one
    // everywhere except in an import (GuardianIT, StudentImportIT). A second phone is E.164 too.
    @Test
    void guardian_primaryWithoutPhone_accepted_secondPhoneChecked() {
        UUID family = UUID.randomUUID();
        inTenantA(() -> {
            insertFamily(family);
            insertGuardian(family, true, null);
        });

        assertThat(countAsOwner("SELECT count(*) FROM guardian WHERE family_id = ? AND phone IS NULL", family))
                .isEqualTo(1);
        assertSqlState(
                () -> inTenantA(() -> jdbcClient
                        .sql("UPDATE guardian SET second_phone = '29118603' WHERE family_id = :family")
                        .param("family", family)
                        .update()),
                CHECK_VIOLATION,
                "ck_guardian_second_phone");
    }

    // AC-14: swapping the primary (clear, then set) in one transaction commits; AC-15: removing the only
    // guardian is rejected; deleting the family cascades to its guardians
    @Test
    void family_primarySwapAndRemovals_checkedAtCommit() {
        UUID family = UUID.randomUUID();
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        inTenantA(() -> {
            insertFamily(family);
            insertGuardian(first, family, true, StudentTestData.nextPhone());
            insertGuardian(second, family, false, StudentTestData.nextPhone());
        });

        inTenantA(() -> {
            jdbcClient
                    .sql("UPDATE guardian SET is_primary = false WHERE id = ?")
                    .param(first)
                    .update();
            jdbcClient
                    .sql("UPDATE guardian SET is_primary = true WHERE id = ?")
                    .param(second)
                    .update();
        });
        assertSqlState(
                () -> inTenantA(() -> jdbcClient
                        .sql("DELETE FROM guardian WHERE id = ?")
                        .param(second)
                        .update()),
                CHECK_VIOLATION,
                "ck_family_guardians");
        inTenantA(() ->
                jdbcClient.sql("DELETE FROM guardian WHERE id = ?").param(first).update());
        assertSqlState(
                () -> inTenantA(() -> jdbcClient
                        .sql("DELETE FROM guardian WHERE id = ?")
                        .param(second)
                        .update()),
                CHECK_VIOLATION,
                "ck_family_guardians");

        inTenantA(() ->
                jdbcClient.sql("DELETE FROM family WHERE id = ?").param(family).update());
        assertThat(countAsOwner("SELECT count(*) FROM guardian WHERE family_id = ?", family))
                .isZero();
    }

    // Q4 / AC-9 / AC-16: one phone = one guardian per organization; another organization may use it
    @Test
    void guardian_phoneUsedInTenant_uniqueViolationButFreeInOtherTenant() {
        String phone = StudentTestData.nextPhone();
        UUID familyA = UUID.randomUUID();
        inTenantA(() -> {
            insertFamily(familyA);
            insertGuardian(familyA, true, phone);
        });

        UUID otherA = UUID.randomUUID();
        assertSqlState(
                () -> inTenantA(() -> {
                    insertFamily(otherA);
                    insertGuardian(otherA, true, phone);
                }),
                UNIQUE_VIOLATION,
                "uq_guardian_tenant_phone");

        UUID familyB = UUID.randomUUID();
        fixture.asTenant(ORG_B, OWNER_B, () -> {
            jdbcClient
                    .sql("INSERT INTO family (id, tenant_id) VALUES (?, ?)")
                    .params(familyB, ORG_B)
                    .update();
            jdbcClient
                    .sql("INSERT INTO guardian (tenant_id, family_id, last_name_fr, first_name_fr, relationship, phone,"
                            + " is_primary, search_text, name_norm_version)"
                            + " VALUES (?, ?, 'Beta', 'Parent', 'FATHER', ?, true, ' beta parent ', 1)")
                    .params(ORG_B, familyB, phone)
                    .update();
            return null;
        });
        assertThat(countAsOwner("SELECT count(*) FROM guardian WHERE phone = ?", phone))
                .isEqualTo(2);
    }

    // AC-26: matricule unique per organization, case-insensitive (race backstop of the registry)
    @Test
    void student_matriculeDifferingOnlyByCase_uniqueViolation() {
        StudentTestData data = new StudentTestData(fixture);
        UUID family = data.family(ORG_A);
        data.student(ORG_A, family, ESTABLISHMENT_A1, "OL-0001");

        assertSqlState(
                () -> inTenantA(() -> insertStudent(family, "ol-0001", "'X'", "'Y'")),
                UNIQUE_VIOLATION,
                "uq_student_tenant_matricule");
    }

    // AC-5: at least one complete script; each script complete or absent
    @Test
    void student_nameRules_checked() {
        UUID family = new StudentTestData(fixture).family(ORG_A);

        assertSqlState(
                () -> inTenantA(() -> insertStudent(family, "N1", "NULL", "NULL")),
                CHECK_VIOLATION,
                "ck_student_name_present");
        assertSqlState(
                () -> inTenantA(() -> insertStudent(family, "N2", "'Ben Salah'", "NULL")),
                CHECK_VIOLATION,
                "ck_student_name_fr_pair");
    }

    // AC-22: archived <=> archive date <=> reason
    @Test
    void student_archivedWithoutDate_rejected() {
        UUID family = new StudentTestData(fixture).family(ORG_A);

        assertSqlState(
                () -> inTenantA(() -> jdbcClient
                        .sql("INSERT INTO student (tenant_id, family_id, establishment_id, matricule, last_name_fr,"
                                + " first_name_fr, status, search_text, name_norm_version)"
                                + " VALUES (?, ?, ?, 'Z1', 'X', 'Y', 'ARCHIVED', ' x y ', 1)")
                        .params(ORG_A, family, ESTABLISHMENT_A1)
                        .update()),
                CHECK_VIOLATION,
                "ck_student_archive");
    }

    private void inTenantA(Runnable action) {
        fixture.asTenant(ORG_A, OWNER_A, () -> {
            action.run();
            return null;
        });
    }

    private void insertFamily(UUID id) {
        jdbcClient
                .sql("INSERT INTO family (id, tenant_id) VALUES (?, ?)")
                .params(id, ORG_A)
                .update();
    }

    private void insertGuardian(UUID family, boolean primary, String phone) {
        insertGuardian(UUID.randomUUID(), family, primary, phone);
    }

    private void insertGuardian(UUID id, UUID family, boolean primary, String phone) {
        jdbcClient
                .sql("INSERT INTO guardian (id, tenant_id, family_id, last_name_fr, first_name_fr, relationship, phone,"
                        + " is_primary, search_text, name_norm_version)"
                        + " VALUES (?, ?, ?, 'Testeur', 'Parent', 'MOTHER', ?, ?, ' testeur parent ', 1)")
                .params(id, ORG_A, family, phone, primary)
                .update();
    }

    private void insertStudent(UUID family, String matricule, String lastNameFr, String firstNameFr) {
        jdbcClient
                .sql("INSERT INTO student (tenant_id, family_id, establishment_id, matricule, last_name_fr,"
                        + " first_name_fr, search_text, name_norm_version)"
                        + " VALUES (?, ?, ?, ?, " + lastNameFr + ", " + firstNameFr + ", ' x ', 1)")
                .params(ORG_A, family, ESTABLISHMENT_A1, matricule)
                .update();
    }

    private long countAsOwner(String sql, Object param) {
        return fixture.asOwner(
                () -> fixture.owner().sql(sql).param(param).query(Long.class).single());
    }

    /** The failure carries {@code sqlState}, and {@code constraint} in its message chain. */
    static void assertSqlState(Runnable action, String sqlState, String constraint) {
        assertThatThrownBy(action::run).satisfies(e -> {
            SQLException sql = sqlException(e);
            assertThat((Throwable) sql).as("SQLException in the cause chain").isNotNull();
            assertThat(sql.getSQLState()).isEqualTo(sqlState);
            assertThat(sql.getMessage()).contains(constraint);
        });
    }

    private static SQLException sqlException(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql) {
                return sql;
            }
        }
        return null;
    }
}
