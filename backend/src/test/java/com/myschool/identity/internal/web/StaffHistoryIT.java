package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-107 AC-29 to AC-31, ADR-0028 §2: the Historique, and its insert-only table. */
@TenantIsolationTest
@RequiredArgsConstructor
class StaffHistoryIT {

    private static final TestUser INVITEE = StaffSchool.person("history", "History Person");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final JdbcClient jdbcClient;

    private StaffSchool school;
    private ApiCalls api;

    @BeforeEach
    void setUp() {
        school = new StaffSchool(fixture, mvc).reset();
        api = new ApiCalls(mvc, fixture);
        school.create(INVITEE);
    }

    // AC-30: from the invitation on, newest first, with the role and the place of that time and who did it
    @Test
    void history_wholeLife_newestFirst() {
        UUID id = school.invited(DIRECTOR_A1, INVITEE.email(), "SECRETARY", ESTABLISHMENT_A1);
        accept(Json.body(school.resend(OWNER_A, id)));
        JsonNode access =
                Json.body(school.member(OWNER_A, INVITEE.id())).get("accesses").get(0);
        school.change(
                OWNER_A,
                INVITEE.id(),
                UUID.fromString(access.get("id").asString()),
                access.get("version").asLong(),
                "ACCOUNTANT",
                null);
        school.add(OWNER_A, INVITEE.id(), "SECRETARY", ESTABLISHMENT_A2);
        school.stop(OWNER_A, INVITEE.id());

        JsonNode page = history(INVITEE.id(), "");

        assertThat(page.get("page").get("totalElements").asInt()).isEqualTo(7);
        List<String> lines = lines(page);
        assertThat(lines.subList(0, 2))
                .containsExactlyInAnyOrder(
                        "ACCESS_STOPPED ACCOUNTANT@all by Owner A",
                        "ACCESS_STOPPED SECRETARY@" + ESTABLISHMENT_A2 + " by Owner A");
        assertThat(lines)
                .endsWith(
                        "ACCESS_ADDED SECRETARY@" + ESTABLISHMENT_A2 + " by Owner A",
                        "ACCESS_CHANGED ACCOUNTANT@all was SECRETARY@" + ESTABLISHMENT_A1 + " by Owner A",
                        "INVITATION_ACCEPTED SECRETARY@" + ESTABLISHMENT_A1 + " by History Person",
                        "INVITATION_RESENT SECRETARY@" + ESTABLISHMENT_A1 + " by Owner A",
                        "INVITED SECRETARY@" + ESTABLISHMENT_A1 + " by Director A1");
        assertThat(lines(history(INVITEE.id(), "?page=2&size=3")))
                .containsExactly("INVITED SECRETARY@" + ESTABLISHMENT_A1 + " by Director A1");
    }

    // AC-31: a refused acceptance leaves no line, whatever the reason
    @Test
    void history_acceptanceRefusedForAnotherOrganization_noLine() {
        // was in A, works in B now
        school.access(ORG_A, INVITEE, "SECRETARY", ESTABLISHMENT_A1);
        school.stop(OWNER_A, INVITEE.id());
        school.access(ORG_B, INVITEE, "SECRETARY", ESTABLISHMENT_B1);
        MvcTestResult refused =
                accept(Json.body(school.invite(OWNER_A, INVITEE.email(), "SECRETARY", ESTABLISHMENT_A1)));
        assertProblem(refused, HttpStatus.CONFLICT, "invitation.accountInOtherOrganization");

        JsonNode page = history(INVITEE.id(), "");

        assertThat(lines(page)).containsExactly("ACCESS_STOPPED SECRETARY@" + ESTABLISHMENT_A1 + " by Owner A");
        assertThat(page.toString()).doesNotContain("rganization");
    }

    // AC-30: an owner too, from now on; empty is not an error
    @Test
    void history_nothingYet_emptyPage() {
        assertThat(history(OWNER_A.id(), "").get("content")).isEmpty();
        assertProblem(
                school.get(OWNER_A, StaffSchool.MEMBERS + UUID.randomUUID() + "/history-events"),
                HttpStatus.NOT_FOUND,
                "staff.memberNotFound");
    }

    // AC-29: insert only, for the application
    @Test
    void staffAccessEvent_updateOrDelete_refused() {
        school.stop(OWNER_A, SECRETARY_A1.id());

        for (String sql : List.of(
                "UPDATE staff_access_event SET role = 'ACCOUNTANT'",
                "DELETE FROM staff_access_event",
                "TRUNCATE staff_access_event")) {
            assertThatThrownBy(() -> fixture.asTenant(
                            ORG_A, OWNER_A, () -> jdbcClient.sql(sql).update()))
                    .as(sql)
                    .hasStackTraceContaining("permission denied");
        }
    }

    // AC-34: the new table in the isolation harness (native SQL without a tenant filter)
    @Test
    void staffAccessEvent_otherOrganization_nothingReadNorWritten() {
        school.stop(OWNER_A, SECRETARY_A1.id());

        String count = "SELECT count(*) FROM staff_access_event";
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> count(count))).isEqualTo(1);
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> count(count))).isZero();
        assertThatThrownBy(() -> fixture.asTenant(
                        ORG_B,
                        OWNER_B,
                        () -> jdbcClient
                                .sql(
                                        "INSERT INTO staff_access_event (tenant_id, occurred_at, actor_user_id, action, role, user_id)"
                                                + " VALUES (?, now(), ?, 'ACCESS_ADDED', 'SECRETARY', ?)")
                                .params(ORG_A, OWNER_B.id(), SECRETARY_A1.id())
                                .update()))
                .hasStackTraceContaining("row-level security");
    }

    private long count(String sql) {
        return jdbcClient.sql(sql).query(Long.class).single();
    }

    private JsonNode history(UUID userId, String query) {
        MvcTestResult result = school.get(OWNER_A, StaffSchool.MEMBERS + userId + "/history-events" + query);
        assertThat(result).hasStatus(HttpStatus.OK);
        return Json.body(result);
    }

    private MvcTestResult accept(JsonNode issued) {
        String url = issued.get("invitationUrl").asString();
        return api.post(
                "/api/v1/invitations/" + url.substring(url.lastIndexOf('/') + 1) + "/accept", null, INVITEE, null);
    }

    private static List<String> lines(JsonNode page) {
        List<String> lines = new ArrayList<>();
        page.get("content").forEach(event -> {
            JsonNode previous = event.get("previous");
            lines.add(event.get("action").asString() + " " + StaffSchool.place(event.get("access"))
                    + (previous.isNull() ? "" : " was " + StaffSchool.place(previous)) + " by "
                    + event.get("actor").get("displayName").asString());
        });
        return lines;
    }
}
