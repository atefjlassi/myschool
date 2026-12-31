package com.myschool.testsupport;

import static com.myschool.testsupport.TenantFixture.ORG_A;

import com.myschool.testsupport.TenantFixture.TestUser;
import java.sql.Types;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-107: people written through the owner connection, and the staff endpoints of ORG_A. */
public final class StaffSchool {

    public static final String STAFF = "/api/v1/staff";
    public static final String MEMBERS = "/api/v1/staff-members/";
    public static final String INVITATIONS = "/api/v1/staff-invitations";

    /** DIRECTOR of all the schools of ORG_A, after {@link #withDirectorOfAll()}. */
    public static final TestUser DIRECTOR_ALL = person("director.all", "Director All");

    private final TenantFixture fixture;
    private final ApiCalls api;

    public StaffSchool(TenantFixture fixture, MockMvcTester mvc) {
        this.fixture = fixture;
        this.api = new ApiCalls(mvc, fixture);
    }

    /** Both organizations with their schools, and nobody else. */
    public StaffSchool reset() {
        fixture.reset();
        fixture.withEstablishments();
        return this;
    }

    public StaffSchool withDirectorOfAll() {
        create(DIRECTOR_ALL);
        access(ORG_A, DIRECTOR_ALL, "DIRECTOR", null);
        return this;
    }

    /** A person not written yet: with a session token only, their user row is created by their first call. */
    public static TestUser person(String login, String displayName) {
        UUID id = UUID.nameUUIDFromBytes(login.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return new TestUser(id, "kc-" + login, login + "@test.local", displayName, false);
    }

    public void create(TestUser user) {
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO app_user (id, keycloak_sub, email, display_name) VALUES (?, ?, ?, ?)")
                .params(user.id(), user.sub(), user.email(), user.displayName())
                .update());
    }

    public UUID access(UUID tenantId, TestUser user, String role, UUID establishmentId) {
        UUID id = UUID.randomUUID();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO membership (id, tenant_id, user_id, role, establishment_id)"
                        + " VALUES (:id, :tenant, :user, :role, :school)")
                .param("id", id)
                .param("tenant", tenantId)
                .param("user", user.id())
                .param("role", role)
                .param("school", establishmentId, Types.OTHER)
                .update());
        return id;
    }

    /** {@code role@school} or {@code role@all} of the active accesses in the database. */
    public List<String> activeAccesses(UUID userId) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT role || '@' || coalesce(establishment_id::text, 'all') FROM membership"
                        + " WHERE user_id = ? AND status = 'ACTIVE' ORDER BY 1")
                .param(userId)
                .query(String.class)
                .list());
    }

    public long count(String sql, Object... params) {
        return fixture.asOwner(
                () -> fixture.owner().sql(sql).params(params).query(Long.class).single());
    }

    /** {@code ACTION role@place} of every event, oldest first. */
    public List<String> events() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT action || ' ' || role || '@' || coalesce(establishment_id::text, 'all')"
                        + " FROM staff_access_event ORDER BY occurred_at, id")
                .query(String.class)
                .list());
    }

    // ------------------------------------------------------------------------------- calls in ORG_A

    public MvcTestResult invite(TestUser caller, String email, String role, UUID establishmentId) {
        Map<String, Object> body = access(role, establishmentId);
        body.put("email", email);
        body.put("language", "fr");
        return api.post(INVITATIONS, body, caller, ORG_A);
    }

    /** Sends an invitation and returns its id. */
    public UUID invited(TestUser caller, String email, String role, UUID establishmentId) {
        return UUID.fromString(Json.body(invite(caller, email, role, establishmentId))
                .get("invitation")
                .get("id")
                .asString());
    }

    public MvcTestResult resend(TestUser caller, UUID invitationId) {
        return api.post(INVITATIONS + "/" + invitationId + "/resend", null, caller, ORG_A);
    }

    public MvcTestResult revoke(TestUser caller, UUID invitationId) {
        return api.post(INVITATIONS + "/" + invitationId + "/revoke", null, caller, ORG_A);
    }

    public MvcTestResult add(TestUser caller, UUID userId, String role, UUID establishmentId) {
        return api.post(MEMBERS + userId + "/accesses", access(role, establishmentId), caller, ORG_A);
    }

    public MvcTestResult change(
            TestUser caller, UUID userId, UUID accessId, long version, String role, UUID establishmentId) {
        Map<String, Object> body = access(role, establishmentId);
        body.put("version", version);
        return api.post(MEMBERS + userId + "/accesses/" + accessId + "/change", body, caller, ORG_A);
    }

    public MvcTestResult remove(TestUser caller, UUID userId, UUID accessId, long version) {
        return api.post(
                MEMBERS + userId + "/accesses/" + accessId + "/remove", Map.of("version", version), caller, ORG_A);
    }

    public MvcTestResult stop(TestUser caller, UUID userId) {
        return api.post(MEMBERS + userId + "/stop", null, caller, ORG_A);
    }

    public MvcTestResult get(TestUser caller, String uri) {
        return api.get(uri, caller, ORG_A);
    }

    public JsonNode staff(TestUser caller) {
        return Json.body(get(caller, STAFF));
    }

    public MvcTestResult member(TestUser caller, UUID userId) {
        return get(caller, MEMBERS + userId);
    }

    /** The person in the list, or null. */
    public static JsonNode find(JsonNode staff, TestUser user) {
        for (JsonNode member : staff.get("members")) {
            if (member.get("userId").asString().equals(user.id().toString())) {
                return member;
            }
        }
        return null;
    }

    /** {@code role@school} or {@code role@all}, in the order of the answer. */
    public static List<String> accesses(JsonNode holder) {
        List<String> found = new java.util.ArrayList<>();
        holder.get("accesses").forEach(access -> found.add(place(access)));
        return found;
    }

    public static String place(JsonNode access) {
        JsonNode school = access.get("establishment");
        return access.get("role").asString() + "@"
                + (school == null || school.isNull() ? "all" : school.get("id").asString());
    }

    private static Map<String, Object> access(String role, UUID establishmentId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("role", role);
        body.put("establishmentId", establishmentId);
        return body;
    }
}
