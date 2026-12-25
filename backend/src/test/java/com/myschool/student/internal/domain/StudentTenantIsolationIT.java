package com.myschool.student.internal.domain;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.student.GuardianRelationship;
import com.myschool.student.LevelPeriod;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentApi;
import com.myschool.student.StudentStatus;
import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-102 AC-29 / ADR-0002 / ADR-0009: the five new tables are isolated per organization, natively (RLS) and
 * through the repositories ({@code @TenantId}); JPA fills {@code tenant_id} and the derived name columns.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentTenantIsolationIT {

    private static final List<String> TABLES =
            List.of("family", "guardian", "student", "student_numbering", "used_matricule");

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;
    private final FamilyRepository familyRepository;
    private final GuardianRepository guardianRepository;
    private final StudentRepository studentRepository;
    private final StudentNumberingRepository studentNumberingRepository;
    private final MatriculeSequencer matriculeSequencer;
    private final StudentApi studentApi;

    private StudentTestData data;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        data = new StudentTestData(fixture);
    }

    // AC-29 (RLS): a native SELECT * as tenant A sees only A's rows of every new table, and B only B's
    @Test
    void nativeSelect_eachTable_onlyOwnTenantRows() {
        UUID familyA = data.family(ORG_A);
        data.student(ORG_A, familyA, ESTABLISHMENT_A1, "A0001");
        UUID familyB = data.family(ORG_B);
        data.student(ORG_B, familyB, ESTABLISHMENT_B1, "B0001");
        fixture.asTenant(ORG_A, OWNER_A, () -> {
            matriculeSequencer.ensureSettingsRow();
            return null;
        });
        fixture.asTenant(ORG_B, OWNER_B, () -> {
            matriculeSequencer.ensureSettingsRow();
            return null;
        });

        for (String table : TABLES) {
            assertThat(tenantsSeenBy(ORG_A, OWNER_A, table)).as(table).containsOnly(ORG_A);
            assertThat(tenantsSeenBy(ORG_B, OWNER_B, table)).as(table).containsOnly(ORG_B);
        }
    }

    // AC-29 (RLS WITH CHECK): tenant A cannot write a row for tenant B, even with B's own family id
    @Test
    void nativeInsert_forOtherTenant_rejectedByRls() {
        UUID familyB = data.family(ORG_B);

        for (String sql : List.of(
                "INSERT INTO family (tenant_id) VALUES ('" + ORG_B + "')",
                "INSERT INTO guardian (tenant_id, family_id, last_name_fr, first_name_fr, relationship, search_text,"
                        + " name_norm_version) VALUES ('" + ORG_B + "', '" + familyB
                        + "', 'X', 'Y', 'OTHER', ' x ', 1)",
                "INSERT INTO used_matricule (tenant_id, matricule_key) VALUES ('" + ORG_B + "', 'X1')",
                "INSERT INTO student_numbering (tenant_id) VALUES ('" + ORG_B + "')")) {
            assertThatThrownBy(() -> fixture.asTenant(
                            ORG_A, OWNER_A, () -> jdbcClient.sql(sql).update()))
                    .as(sql)
                    .hasStackTraceContaining("row-level security");
        }
    }

    // AC-29: by id through the repositories and StudentApi, tenant B finds nothing of A
    @Test
    void repositories_byIdFromOtherTenant_empty() {
        UUID familyA = data.family(ORG_A);
        UUID studentA = data.student(ORG_A, familyA, ESTABLISHMENT_A1, "A0001");
        UUID guardianA = data.guardian(ORG_A, familyA, StudentTestData.nextPhone());

        fixture.asTenant(ORG_B, OWNER_B, () -> {
            assertThat(familyRepository.findById(familyA)).isEmpty();
            assertThat(guardianRepository.findById(guardianA)).isEmpty();
            assertThat(studentRepository.findById(studentA)).isEmpty();
            assertThat(studentRepository.findAll()).isEmpty();
            assertThat(studentNumberingRepository.findFirstByOrderByIdAsc()).isEmpty();
            assertThat(studentApi.findStudent(studentA)).isEmpty();
            assertThat(studentApi.findFamily(familyA)).isEmpty();
            return null;
        });
        fixture.asTenant(ORG_A, OWNER_A, () -> {
            assertThat(studentApi.findStudent(studentA)).hasValueSatisfying(ref -> {
                assertThat(ref.familyId()).isEqualTo(familyA);
                assertThat(ref.status()).isEqualTo(StudentStatus.ACTIVE);
            });
            assertThat(studentApi.findFamily(familyA))
                    .hasValueSatisfying(ref -> assertThat(ref.studentIds()).containsExactly(studentA));
            return null;
        });
    }

    // F-105: the levels of a student of A are not found from B
    @Test
    void levelsOf_fromOtherTenant_empty() {
        EnrollmentTestData school = new EnrollmentTestData(fixture);
        UUID year = school.runningYear(ORG_A, ESTABLISHMENT_A1);
        UUID level = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_1, "1B");
        UUID student = data.student(ORG_A, data.family(ORG_A), ESTABLISHMENT_A1, "A0001");
        LocalDate from = EnrollmentTestData.YEAR_START;
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, year, level, null, from);

        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> studentApi.levelsOf(student, year)))
                .containsExactly(new LevelPeriod(level, from, null));
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> studentApi.levelsOf(student, year)))
                .isEmpty();
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> studentApi.findEnrolled(List.of(student), year)))
                .singleElement()
                .satisfies(found -> assertThat(found.offeredLevelId()).isEqualTo(level));
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> studentApi.findEnrolled(List.of(student), year)))
                .isEmpty();
    }

    // AC-29 (phone lookup basis): a phone of A is not found from B
    @Test
    void guardianByPhone_fromOtherTenant_empty() {
        String phone = StudentTestData.nextPhone();
        UUID familyA = data.family(ORG_A);
        data.guardian(ORG_A, familyA, phone);

        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> guardianRepository.findByPhone(phone)))
                .isEmpty();
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> guardianRepository.findByPhone(phone)))
                .isPresent();
    }

    // ADR-0002 + design 4.3: JPA sets tenant_id from the scope and computes the derived name columns on
    // persist and on rename
    @Test
    void persist_entities_tenantAndDerivedColumnsSet() {
        UUID studentId = fixture.asTenant(ORG_A, OWNER_A, () -> {
            Family family = familyRepository.saveAndFlush(Family.builder().build());
            Guardian guardian = Guardian.builder()
                    .familyId(family.getId())
                    .relationship(GuardianRelationship.MOTHER)
                    .phone(StudentTestData.nextPhone())
                    .primary(true)
                    .build();
            guardian.setNames(new PersonNames("Trabelsi", "Amel", "الطرابلسي", "أمل"));
            guardianRepository.saveAndFlush(guardian);
            Student student = Student.builder()
                    .familyId(family.getId())
                    .establishmentId(ESTABLISHMENT_A1)
                    .matricule("00001")
                    .build();
            student.setNames(new PersonNames("Ben Salah", "Yassine", null, null));
            return studentRepository.saveAndFlush(student).getId();
        });

        Map<String, Object> row = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT tenant_id, status, search_text, name_key_fr, name_key_ar, sort_key_fr, name_norm_version,"
                        + " created_by FROM student WHERE id = ?")
                .param(studentId)
                .query()
                .singleRow());
        assertThat(row)
                .containsEntry("tenant_id", ORG_A)
                .containsEntry("status", "ACTIVE")
                .containsEntry("search_text", " ben salah yassine ")
                .containsEntry("name_key_fr", "bensalah|yassine")
                .containsEntry("sort_key_fr", "ben salah yassine")
                .containsEntry("name_norm_version", 1)
                .containsEntry("created_by", OWNER_A.id());
        assertThat(row.get("name_key_ar")).isNull();

        fixture.asTenant(ORG_A, OWNER_A, () -> {
            Student student = studentRepository.findById(studentId).orElseThrow();
            student.setNames(new PersonNames("Ben Salah", "Yassine", "بن صالح", "ياسين"));
            return studentRepository.saveAndFlush(student);
        });
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT name_key_ar FROM student WHERE id = ?")
                        .param(studentId)
                        .query(String.class)
                        .single()))
                .isEqualTo("بنصالح|ياسين");
    }

    private List<UUID> tenantsSeenBy(UUID tenantId, TenantFixture.TestUser user, String table) {
        return fixture.asTenant(
                tenantId,
                user,
                () -> jdbcClient
                        .sql("SELECT tenant_id FROM " + table)
                        .query(UUID.class)
                        .list());
    }
}
