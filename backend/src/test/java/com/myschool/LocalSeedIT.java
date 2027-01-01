package com.myschool;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.text.TextFolding;
import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.NameNormalizer;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * AC-14: the dev seed (Flyway repeatable migration, local-profile location) loads 2 organizations and
 * 6 memberships whose users match the Keycloak realm users file (F-006 AC-11: teacher.a, teacher.b, parent). Uses the same location list as
 * {@code application-local.yml} (FlywayLocationsTest checks it is local-only). Never calls
 * {@code fixture.reset()}: that would truncate the seed.
 */
@TenantIsolationTest
@TestPropertySource(properties = "spring.flyway.locations=classpath:db/migration,classpath:db/seed/local")
@RequiredArgsConstructor
class LocalSeedIT {

    private static final String ORG_A = "0193b1c2-7a00-7000-8000-00000000000a";
    private static final String ORG_B = "0193b1c2-7a00-7000-8000-00000000000b";

    private final TenantFixture fixture;

    // AC-14
    @Test
    void seed_localLocation_loadsTwoOrganizationsAndSixMemberships() {
        assertThat(count("SELECT count(*) FROM organization")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM app_user")).isEqualTo(6);
        assertThat(count("SELECT count(*) FROM membership")).isEqualTo(6);
    }

    // AC-14 + F-006 AC-11: owner.a OWNER@A, secretary.b SECRETARY@B, teacher.a TEACHER@A, teacher.b TEACHER@B,
    // parent PARENT@A + PARENT@B (the only account with two organizations), admin none
    @Test
    void seed_memberships_matchDesign() {
        List<String> memberships = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT u.email || ':' || m.role || '@' || m.tenant_id FROM membership m"
                        + " JOIN app_user u ON u.id = m.user_id ORDER BY 1")
                .query(String.class)
                .list());

        assertThat(memberships)
                .containsExactly(
                        "owner.a@myschool.local:OWNER@" + ORG_A,
                        "parent@myschool.local:PARENT@" + ORG_A,
                        "parent@myschool.local:PARENT@" + ORG_B,
                        "secretary.b@myschool.local:SECRETARY@" + ORG_B,
                        "teacher.a@myschool.local:TEACHER@" + ORG_A,
                        "teacher.b@myschool.local:TEACHER@" + ORG_B);
    }

    // F-201: one level with the usual subjects, and what teacher.a gives in 7B1; the keys are those of the application
    @Test
    void seed_subjects_7BFilledWithTheKeysOfTheApplication() {
        assertThat(count("SELECT count(*) FROM level_subject")).isEqualTo(16);
        assertThat(count("SELECT count(*) FROM level_subject WHERE coefficient IS NULL"))
                .isZero();
        assertThat(count("SELECT count(*) FROM teacher_class_subject")).isEqualTo(2);
        List<Map<String, Object>> subjects = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT name_fr, name_ar, name_fr_key, name_ar_key FROM subject")
                .query()
                .listOfRows());
        assertThat(subjects)
                .hasSize(16)
                .allSatisfy(row -> assertThat(row)
                        .containsEntry("name_fr_key", TextFolding.fold((String) row.get("name_fr")))
                        .containsEntry("name_ar_key", TextFolding.fold((String) row.get("name_ar"))));
    }

    // AC-14: app_user.keycloak_sub = fixed Keycloak user ids of the realm users file; each user's
    // active_tenant_id is one of their memberships
    @Test
    void seed_users_matchKeycloakUsersFile() throws IOException {
        JsonNode users = realmUsers();
        Map<String, String> subByEmail = fixture
                .owner()
                .sql("SELECT email, keycloak_sub FROM app_user")
                .query((rs, n) -> Map.entry(rs.getString(1), rs.getString(2)))
                .list()
                .stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));

        assertThat(users.size()).isEqualTo(6);
        for (JsonNode user : users) {
            String email = user.get("username").asString();
            assertThat(subByEmail).as(email).containsEntry(email, user.get("id").asString());
            JsonNode activeTenant = user.path("attributes").path("active_tenant_id");
            if (!activeTenant.isMissingNode()) {
                Set<String> tenants = fixture.asOwner(() -> Set.copyOf(fixture.owner()
                        .sql("SELECT m.tenant_id::text FROM membership m JOIN app_user u ON u.id = m.user_id"
                                + " WHERE u.keycloak_sub = ?")
                        .param(user.get("id").asString())
                        .query(String.class)
                        .list()));
                assertThat(tenants).as(email).contains(activeTenant.get(0).asString());
            }
        }
    }

    // F-006 AC-11 / design 2.6: the seed passed the guard; the binding tables match it
    @Test
    void seed_f006_accountBindings() {
        List<String> bindings = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT u.email || ':' || b.tenant_count || ':' || (b.staff_tenant_id IS NOT NULL)"
                        + " FROM account_binding b JOIN app_user u ON u.id = b.user_id ORDER BY 1")
                .query(String.class)
                .list());

        assertThat(bindings)
                .containsExactly(
                        "owner.a@myschool.local:1:true",
                        "parent@myschool.local:2:false",
                        "secretary.b@myschool.local:1:true",
                        "teacher.a@myschool.local:1:true",
                        "teacher.b@myschool.local:1:true");
    }

    // F-004: readable slugs, plan, and one pending invitation for El Amal with the documented dev token
    @Test
    void seed_f004_slugsPlanAndDevInvitation() {
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT slug FROM organization ORDER BY slug")
                        .query(String.class)
                        .list()))
                .containsExactly("el-amal", "les-oliviers");
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql(
                                "SELECT tenant_id::text || ':' || status || ':' || email FROM invitation WHERE token_hash = ?")
                        .param(com.myschool.testsupport.InvitationFixture.hash(
                                "dev-only-invitation-token-el-amal-owner-b00"))
                        .query(String.class)
                        .single()))
                .isEqualTo(ORG_B + ":PENDING:owner.b@myschool.local");
    }

    // F-101 design 3.8: Les Oliviers fully set up (1 establishment, year with 3 terms, 9 levels, 18 classes,
    // 2 services, every step + DONE); El Amal has nothing (empty wizard for the owner.b invitation)
    @Test
    void seed_f101_orgACompleteOrgBEmpty() {
        assertThat(countFor("establishment", ORG_A)).isEqualTo(1);
        assertThat(countFor("academic_year", ORG_A)).isEqualTo(1);
        assertThat(countFor("term", ORG_A)).isEqualTo(3);
        assertThat(countFor("offered_level", ORG_A)).isEqualTo(9);
        assertThat(countFor("school_class", ORG_A)).isEqualTo(18);
        assertThat(countFor("school_service", ORG_A)).isEqualTo(2);
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT step FROM setup_progress WHERE tenant_id = ?::uuid ORDER BY step")
                        .param(ORG_A)
                        .query(String.class)
                        .list()))
                .containsExactly(
                        "ACADEMIC_YEAR", "CLASSES", "DONE", "ESTABLISHMENTS", "LEVELS", "ORGANIZATION", "SERVICES");
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT name FROM school_class WHERE tenant_id = ?::uuid ORDER BY name LIMIT 3")
                        .param(ORG_A)
                        .query(String.class)
                        .list()))
                .containsExactly("1B1", "1B2", "2B1");
        for (String table : List.of(
                "establishment",
                "academic_year",
                "offered_level",
                "school_class",
                "school_service",
                "setup_progress")) {
            assertThat(countFor(table, ORG_B)).as(table).isZero();
        }
    }

    // F-111: teacher.a teaches two classes of Les Oliviers; teacher.b has a TEACHER access without a school
    @Test
    void seed_f111_teacherWithTwoClasses() {
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT u.email || ':' || c.name FROM teacher_class t"
                                + " JOIN app_user u ON u.id = t.user_id"
                                + " JOIN school_class c ON c.id = t.school_class_id"
                                + " JOIN membership m ON m.user_id = t.user_id AND m.role = 'TEACHER'"
                                + " AND m.establishment_id = t.establishment_id"
                                + " WHERE t.to_date IS NULL ORDER BY 1")
                        .query(String.class)
                        .list()))
                .containsExactly("teacher.a@myschool.local:5B1", "teacher.a@myschool.local:7B1");
        assertThat(countFor("teacher_class", ORG_B)).isZero();
    }

    // F-102 design 3.6 (Gate 2 Q9): prototype sample in Les Oliviers (10 families, 12 guardians, 12 students
    // 00001..00012 with 2 archived, next matricule 00013); El Amal has none
    @Test
    void seed_f102_orgASampleOrgBEmpty() {
        assertThat(countFor("family", ORG_A)).isEqualTo(10);
        assertThat(countFor("guardian", ORG_A)).isEqualTo(12);
        assertThat(countFor("student", ORG_A)).isEqualTo(12);
        assertThat(countFor("used_matricule", ORG_A)).isEqualTo(12);
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM student WHERE tenant_id = ?::uuid AND status = 'ARCHIVED'")
                        .param(ORG_A)
                        .query(Long.class)
                        .single()))
                .isEqualTo(2);
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT prefix || ':' || width || ':' || next_number FROM student_numbering"
                                + " WHERE tenant_id = ?::uuid")
                        .param(ORG_A)
                        .query(String.class)
                        .single()))
                .isEqualTo(":5:13");
        for (String table : List.of("family", "guardian", "student", "student_numbering", "used_matricule")) {
            assertThat(countFor(table, ORG_B)).as(table).isZero();
        }
    }

    // F-102 design 4.3: the seed's SQL folding produces exactly NameNormalizer's derived columns
    @Test
    void seed_f102_derivedNameColumnsMatchNameNormalizer() {
        List<Map<String, Object>> students = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT * FROM student WHERE tenant_id = ?::uuid")
                .param(ORG_A)
                .query()
                .listOfRows());
        List<Map<String, Object>> guardians = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT * FROM guardian WHERE tenant_id = ?::uuid")
                .param(ORG_A)
                .query()
                .listOfRows());

        assertThat(students).hasSize(12).allSatisfy(row -> {
            PersonNames names = names(row);
            assertThat(row.get("search_text")).isEqualTo(NameNormalizer.searchText(names));
            assertThat(row.get("name_key_fr"))
                    .isEqualTo(NameNormalizer.nameKey(names.lastNameFr(), names.firstNameFr()));
            assertThat(row.get("name_key_ar"))
                    .isEqualTo(NameNormalizer.nameKey(names.lastNameAr(), names.firstNameAr()));
            assertThat(row.get("sort_key_fr"))
                    .isEqualTo(NameNormalizer.sortKey(names.lastNameFr(), names.firstNameFr()));
            assertThat(row.get("sort_key_ar"))
                    .isEqualTo(NameNormalizer.sortKey(names.lastNameAr(), names.firstNameAr()));
        });
        assertThat(guardians).hasSize(12).allSatisfy(row -> {
            PersonNames names = names(row);
            assertThat(row.get("search_text")).isEqualTo(NameNormalizer.searchText(names));
            assertThat(row.get("sort_key_ar"))
                    .isEqualTo(NameNormalizer.sortKey(names.lastNameAr(), names.firstNameAr()));
        });
    }

    private static PersonNames names(Map<String, Object> row) {
        return new PersonNames(
                (String) row.get("last_name_fr"),
                (String) row.get("first_name_fr"),
                (String) row.get("last_name_ar"),
                (String) row.get("first_name_ar"));
    }

    private long countFor(String table, String tenantId) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT count(*) FROM " + table + " WHERE tenant_id = ?::uuid")
                .param(tenantId)
                .query(Long.class)
                .single());
    }

    private long count(String sql) {
        return fixture.asOwner(() -> fixture.owner().sql(sql).query(Long.class).single());
    }

    private static JsonNode realmUsers() throws IOException {
        try (InputStream in = new ClassPathResource("keycloak/myschool-users-0.json").getInputStream()) {
            return JsonMapper.builder().build().readTree(in).get("users");
        }
    }
}
