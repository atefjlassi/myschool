package com.myschool;

import static org.assertj.core.api.Assertions.assertThat;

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
 * 4 memberships whose users match the Keycloak realm users file. Uses the same location list as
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
    void seed_localLocation_loadsTwoOrganizationsAndFourMemberships() {
        assertThat(count("SELECT count(*) FROM organization")).isEqualTo(2);
        assertThat(count("SELECT count(*) FROM app_user")).isEqualTo(4);
        assertThat(count("SELECT count(*) FROM membership")).isEqualTo(4);
    }

    // AC-14: owner.a OWNER@A, secretary.b SECRETARY@B, teacher TEACHER@A + TEACHER@B, admin none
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
                        "secretary.b@myschool.local:SECRETARY@" + ORG_B,
                        "teacher@myschool.local:TEACHER@" + ORG_A,
                        "teacher@myschool.local:TEACHER@" + ORG_B);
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

        assertThat(users.size()).isEqualTo(4);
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

    private long count(String sql) {
        return fixture.asOwner(() -> fixture.owner().sql(sql).query(Long.class).single());
    }

    private static JsonNode realmUsers() throws IOException {
        try (InputStream in = new ClassPathResource("keycloak/myschool-users-0.json").getInputStream()) {
            return JsonMapper.builder().build().readTree(in).get("users");
        }
    }
}
