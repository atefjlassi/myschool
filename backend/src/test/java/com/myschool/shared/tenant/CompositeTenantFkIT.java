package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.StructureIds;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;

/**
 * F-101 AC-12 / ADR-0014 section 2: referential-integrity checks bypass RLS, so every foreign key from a
 * tenant-owned table to another tenant-owned table includes {@code tenant_id} on both sides. Checked
 * over the whole catalogue (later tables are covered automatically), plus cross-tenant inserts.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class CompositeTenantFkIT {

    private final TenantFixture fixture;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
    }

    // ADR-0014: catalogue rule
    @Test
    void foreignKeys_betweenTenantTables_includeTenantIdOnBothSides() {
        List<Map<String, Object>> foreignKeys = fixture.owner().sql("""
                        SELECT c.conname,
                               c.conrelid::regclass::text AS child,
                               c.confrelid::regclass::text AS parent,
                               EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.conrelid
                                        AND a.attname = 'tenant_id' AND a.attnum = ANY (c.conkey)) AS child_has,
                               EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.confrelid
                                        AND a.attname = 'tenant_id' AND a.attnum = ANY (c.confkey)) AS parent_has,
                               array_position(c.conkey, (SELECT a.attnum FROM pg_attribute a WHERE a.attrelid = c.conrelid
                                                           AND a.attname = 'tenant_id'))
                                 = array_position(c.confkey, (SELECT a.attnum FROM pg_attribute a
                                                               WHERE a.attrelid = c.confrelid
                                                                 AND a.attname = 'tenant_id')) AS aligned
                          FROM pg_constraint c
                         WHERE c.contype = 'f'
                           AND c.connamespace = 'public'::regnamespace
                           AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.conrelid
                                        AND a.attname = 'tenant_id' AND NOT a.attisdropped)
                           AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.confrelid
                                        AND a.attname = 'tenant_id' AND NOT a.attisdropped)
                        """).query().listOfRows();

        assertThat(foreignKeys)
                .extracting(row -> row.get("conname"))
                .contains(
                        "fk_membership_establishment",
                        // F-107
                        "fk_invitation_establishment",
                        "fk_staff_access_event_establishment",
                        "fk_staff_access_event_previous_establishment",
                        "fk_staff_access_event_invitation",
                        "fk_academic_year_establishment",
                        "fk_term_academic_year",
                        "fk_offered_level_academic_year",
                        "fk_school_class_offered_level",
                        "fk_school_class_academic_year",
                        "fk_school_service_establishment",
                        "fk_setup_progress_establishment",
                        // F-102
                        "fk_guardian_family",
                        "fk_student_family",
                        "fk_student_establishment",
                        // F-105
                        "fk_payment_family",
                        "fk_payment_payer",
                        "fk_payment_means_payment",
                        "fk_payment_allocation_means",
                        "fk_payment_allocation_installment",
                        "fk_refund_line_means",
                        "fk_receipt_payment");
        assertThat(foreignKeys)
                .allSatisfy(row -> assertThat(row)
                        .as(row.get("conname") + " " + row.get("child") + " -> " + row.get("parent"))
                        .containsEntry("child_has", true)
                        .containsEntry("parent_has", true)
                        // tenant_id must reference tenant_id (same position in both column lists)
                        .containsEntry("aligned", true));
    }

    // AC-12: even with the RLS bypass, a row of tenant A cannot reference tenant B's parent (23503)
    @Test
    void insert_referenceToOtherTenantsParent_foreignKeyViolation() {
        StructureIds b = fixture.insertStructure(ORG_B, ESTABLISHMENT_B1);

        assertForeignKeyViolation(
                "INSERT INTO academic_year (tenant_id, establishment_id, label, start_date, end_date)"
                        + " VALUES (?, ?, '2030-2031', DATE '2030-09-15', DATE '2031-06-30')",
                ORG_A,
                ESTABLISHMENT_B1);
        assertForeignKeyViolation(
                "INSERT INTO school_service (tenant_id, establishment_id, type, name_fr) VALUES (?, ?, 'CLUB', 'x')",
                ORG_A,
                ESTABLISHMENT_B1);
        assertForeignKeyViolation(
                "INSERT INTO membership (tenant_id, user_id, role, establishment_id) VALUES (?, '" + TEACHER_A.id()
                        + "', 'DIRECTOR', ?)",
                ORG_A,
                ESTABLISHMENT_B1);
        assertForeignKeyViolation(
                "INSERT INTO invitation (tenant_id, establishment_id, email, role, language, token_hash, expires_at,"
                        + " last_sent_at) VALUES (?, ?, 'x@example.tn', 'SECRETARY', 'fr', repeat('a', 64), now(), now())",
                ORG_A,
                ESTABLISHMENT_B1);
        assertForeignKeyViolation(
                "INSERT INTO school_class (tenant_id, establishment_id, academic_year_id, offered_level_id, name)"
                        + " VALUES (?, '" + ESTABLISHMENT_A1 + "', '" + b.yearId() + "', ?, 'X1')",
                ORG_A,
                b.offeredLevelId());
    }

    // F-102 AC-29: a guardian or student of A cannot reference B's family, a student of A cannot be kept in
    // B's establishment (owner connection with the RLS bypass: only the composite FKs stop it)
    @Test
    void insert_f102ReferenceToOtherTenantsParent_foreignKeyViolation() {
        UUID familyB = UUID.randomUUID();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO family (id, tenant_id) VALUES (?, ?);"
                        + " INSERT INTO guardian (tenant_id, family_id, last_name_fr, first_name_fr, relationship,"
                        + " phone, is_primary, search_text, name_norm_version)"
                        + " VALUES (?, ?, 'Beta', 'Parent', 'MOTHER', '+21620009001', true, ' beta parent ', 1)")
                .params(familyB, ORG_B, ORG_B, familyB)
                .update());

        assertForeignKeyViolation(
                "INSERT INTO guardian (tenant_id, family_id, last_name_fr, first_name_fr, relationship,"
                        + " search_text, name_norm_version) VALUES (?, ?, 'X', 'Y', 'OTHER', ' x y ', 1)",
                ORG_A,
                familyB);
        assertForeignKeyViolation(
                "INSERT INTO student (tenant_id, family_id, establishment_id, matricule, last_name_fr,"
                        + " first_name_fr, search_text, name_norm_version)"
                        + " VALUES (?, ?, '" + ESTABLISHMENT_A1 + "', 'X1', 'X', 'Y', ' x y ', 1)",
                ORG_A,
                familyB);
        assertForeignKeyViolation(
                "INSERT INTO student (tenant_id, family_id, establishment_id, matricule, last_name_fr,"
                        + " first_name_fr, search_text, name_norm_version)"
                        + " VALUES (?, '" + familyB + "', ?, 'X2', 'X', 'Y', ' x y ', 1)",
                ORG_B,
                ESTABLISHMENT_A1);
    }

    private void assertForeignKeyViolation(String sql, UUID tenantId, UUID foreignId) {
        assertThatThrownBy(() -> fixture.asOwner(() ->
                        fixture.owner().sql(sql).params(tenantId, foreignId).update()))
                .as(sql)
                .isInstanceOf(DataAccessException.class)
                .satisfies(
                        e -> assertThat(((SQLException) ((DataAccessException) e).getMostSpecificCause()).getSQLState())
                                .isEqualTo("23503"));
    }
}
