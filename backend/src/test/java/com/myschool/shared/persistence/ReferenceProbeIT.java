package com.myschool.shared.persistence;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.tenant.TenantMissingException;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-102 design 6.9 / AC-23 / AC-24: {@link ReferenceProbe} finds references through the catalogue, so a table
 * added by a later feature counts automatically. A test-only table plays F-103's enrollment, referencing the
 * student with the wide key {@code (tenant_id, establishment_id, student_id)} (ADR-0014 §1b (f)).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class ReferenceProbeIT {

    private static final List<String> AGGREGATE = List.of("guardian", "staff_family", "student");

    private final TenantFixture fixture;
    private final ReferenceProbe probe;
    private final JdbcClient jdbcClient;

    private StudentTestData data;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        data = new StudentTestData(fixture);
        fixture.asOwner(() -> fixture.owner().sql("""
                        CREATE TABLE test_enrollment (
                            id               UUID PRIMARY KEY DEFAULT uuidv7(),
                            tenant_id        UUID NOT NULL,
                            establishment_id UUID NOT NULL,
                            student_id       UUID NOT NULL,
                            CONSTRAINT fk_test_enrollment_student FOREIGN KEY (tenant_id, establishment_id, student_id)
                                REFERENCES student (tenant_id, establishment_id, id)
                        )""").update());
    }

    @AfterEach
    void tearDown() {
        fixture.asOwner(() ->
                fixture.owner().sql("DROP TABLE IF EXISTS test_enrollment").update());
    }

    // design 6.9: the aggregate's own tables are excluded; a new referencing table is found automatically
    @Test
    void references_catalogue_newTableFoundAggregateExcluded() {
        List<ReferenceProbe.Reference> toStudent =
                fixture.asTenant(ORG_A, OWNER_A, () -> probe.references("student", Set.of()));
        List<ReferenceProbe.Reference> toFamily =
                fixture.asTenant(ORG_A, OWNER_A, () -> probe.references("family", AGGREGATE));

        assertThat(toStudent)
                .extracting(ReferenceProbe.Reference::table, ReferenceProbe.Reference::quotedColumn)
                .containsExactlyInAnyOrder(
                        // F-103: the real one, found without any change to the probe
                        org.assertj.core.groups.Tuple.tuple("enrollment", "student_id"),
                        // F-104: a student with fees cannot be deleted
                        org.assertj.core.groups.Tuple.tuple("fee_review", "student_id"),
                        org.assertj.core.groups.Tuple.tuple("installment", "student_id"),
                        org.assertj.core.groups.Tuple.tuple("opening_balance", "student_id"),
                        org.assertj.core.groups.Tuple.tuple("student_fee_file", "student_id"),
                        org.assertj.core.groups.Tuple.tuple("subscription", "student_id"),
                        org.assertj.core.groups.Tuple.tuple("test_enrollment", "student_id"));
        // F-105 AC-36: a family with a payment cannot be deleted
        assertThat(toFamily)
                .extracting(ReferenceProbe.Reference::table)
                .containsExactlyInAnyOrder("credit_use", "payment", "refund");
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> probe.references("family", Set.of())))
                .extracting(ReferenceProbe.Reference::table)
                .containsExactlyInAnyOrder("credit_use", "guardian", "payment", "refund", "staff_family", "student");
    }

    // AC-23: a referenced student is in use, an unreferenced one is not; another tenant never sees A's rows
    @Test
    void isReferenced_enrollmentRow_onlyForThatStudentAndTenant() {
        UUID family = data.family(ORG_A);
        UUID enrolled = data.student(ORG_A, family, ESTABLISHMENT_A1, "A1");
        UUID free = data.student(ORG_A, family, ESTABLISHMENT_A1, "A2");
        enroll(enrolled, ESTABLISHMENT_A1);

        assertThat(inA(() -> probe.isReferenced("student", enrolled, Set.of()))).isTrue();
        assertThat(inA(() -> probe.isReferenced("student", free, Set.of()))).isFalse();
        // the same answer for several at once
        assertThat(inA(() -> probe.referenced("student", List.of(enrolled, free), Set.of())))
                .containsExactly(enrolled);
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> probe.referenced("student", List.of(enrolled), Set.of())))
                .isEmpty();
        assertThat(inA(() -> probe.isReferenced("student", enrolled, Set.of("test_enrollment"))))
                .isFalse();
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> probe.isReferenced("student", enrolled, Set.of())))
                .isFalse();
        // the family is referenced by its own students and guardians only: not in use outside the aggregate
        assertThat(inA(() -> probe.isReferenced("family", family, AGGREGATE))).isFalse();
        assertThat(inA(() -> probe.isReferenced("family", family, Set.of()))).isTrue();
    }

    // design 6.9: tenant required, table names validated
    @Test
    void isReferenced_noTenantOrBadTable_rejected() {
        assertThatThrownBy(() -> fixture.withoutScope(() -> probe.isReferenced("student", UUID.randomUUID(), Set.of())))
                .isInstanceOf(TenantMissingException.class);
        assertThatThrownBy(() -> inA(() -> probe.references("student; DROP TABLE family", Set.of())))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // AC-24 / ADR-0014 §1b (f): moving a referenced student to another establishment fails at the database
    // (23503 on the wide key), an unreferenced one moves
    @Test
    void changeEstablishment_referencedByWideKey_foreignKeyViolation() {
        UUID family = data.family(ORG_A);
        UUID enrolled = data.student(ORG_A, family, ESTABLISHMENT_A1, "A1");
        UUID free = data.student(ORG_A, family, ESTABLISHMENT_A1, "A2");
        enroll(enrolled, ESTABLISHMENT_A1);

        assertThatThrownBy(() -> inA(() -> jdbcClient
                        .sql("UPDATE student SET establishment_id = ? WHERE id = ?")
                        .params(ESTABLISHMENT_A2, enrolled)
                        .update()))
                .satisfies(e -> assertThat(sqlState(e)).isEqualTo(DataIntegrity.FOREIGN_KEY_VIOLATION));
        assertThat(inA(() -> jdbcClient
                        .sql("UPDATE student SET establishment_id = ? WHERE id = ?")
                        .params(ESTABLISHMENT_A2, free)
                        .update()))
                .isEqualTo(1);
        // an enrollment can only point at the student's current establishment
        assertThatThrownBy(() -> enroll(free, ESTABLISHMENT_A1))
                .satisfies(e -> assertThat(sqlState(e)).isEqualTo(DataIntegrity.FOREIGN_KEY_VIOLATION));
    }

    private void enroll(UUID studentId, UUID establishmentId) {
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO test_enrollment (tenant_id, establishment_id, student_id) VALUES (?, ?, ?)")
                .params(ORG_A, establishmentId, studentId)
                .update());
    }

    private <T> T inA(java.util.function.Supplier<T> action) {
        return fixture.asTenant(ORG_A, OWNER_A, action);
    }

    private static String sqlState(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql) {
                return sql.getSQLState();
            }
        }
        return null;
    }
}
