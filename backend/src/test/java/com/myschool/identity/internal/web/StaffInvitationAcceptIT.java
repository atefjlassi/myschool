package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-107 AC-16 to AC-19: what a staff invitation opens, and when it no longer does. */
@TenantIsolationTest
@RequiredArgsConstructor
class StaffInvitationAcceptIT {

    private static final TestUser INVITEE = StaffSchool.person("invitee", "Invitee Test");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StaffSchool school;
    private ApiCalls api;

    @BeforeEach
    void setUp() {
        school = new StaffSchool(fixture, mvc).reset();
        api = new ApiCalls(mvc, fixture);
    }

    // AC-16, the trap: an invitation for school 1 must not open school 2
    @Test
    void accept_oneSchool_opensOnlyThatSchool() {
        String token = token(school.invite(OWNER_A, INVITEE.email(), "SECRETARY", ESTABLISHMENT_A1));

        assertThat(accept(token, INVITEE)).hasStatus(HttpStatus.OK);

        assertThat(school.activeAccesses(inviteeId())).containsExactly("SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(api.get(ApiCalls.years(ESTABLISHMENT_A1), INVITEE, ORG_A)).hasStatus(HttpStatus.OK);
        assertProblem(
                api.get(ApiCalls.years(ESTABLISHMENT_A2), INVITEE, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // F-111 AC-1, AC-14: a teacher gets one school, and none of the pages of the office
    @Test
    void accept_teacher_oneSchoolAndNoOfficePage() {
        String token = token(school.invite(DIRECTOR_A1, INVITEE.email(), "TEACHER", ESTABLISHMENT_A1));

        assertThat(Json.body(accept(token, INVITEE)).get("role").asString()).isEqualTo("TEACHER");

        assertThat(school.activeAccesses(inviteeId())).containsExactly("TEACHER@" + ESTABLISHMENT_A1);
        assertProblem(
                api.get(ApiCalls.years(ESTABLISHMENT_A1), INVITEE, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // AC-16
    @Test
    void accept_allSchools_opensEverySchool() {
        String token = token(school.invite(OWNER_A, INVITEE.email(), "SECRETARY", null));

        assertThat(accept(token, INVITEE)).hasStatus(HttpStatus.OK);

        assertThat(school.activeAccesses(inviteeId())).containsExactly("SECRETARY@all");
        assertThat(api.get(ApiCalls.years(ESTABLISHMENT_A1), INVITEE, ORG_A)).hasStatus(HttpStatus.OK);
        assertThat(api.get(ApiCalls.years(ESTABLISHMENT_A2), INVITEE, ORG_A)).hasStatus(HttpStatus.OK);
    }

    // AC-17: role and school of the person, for the menus and the home page; AC-29: both traces
    @Test
    void accept_thenMe_roleAndSchoolOnly() {
        UUID invitation = null;
        MvcTestResult sent = school.invite(DIRECTOR_A1, INVITEE.email(), "ACCOUNTANT", ESTABLISHMENT_A1);
        invitation = UUID.fromString(Json.body(sent).get("invitation").get("id").asString());

        MvcTestResult accepted = accept(token(sent), INVITEE);

        assertThat(Json.body(accepted).get("role").asString()).isEqualTo("ACCOUNTANT");
        JsonNode me = Json.body(api.get("/api/v1/me", INVITEE, ORG_A));
        assertThat(me.get("roles").toString()).isEqualTo("[\"ACCOUNTANT\"]");
        assertThat(me.get("establishments")).hasSize(1);
        assertThat(me.get("establishments").get(0).get("id").asString()).isEqualTo(ESTABLISHMENT_A1.toString());
        assertThat(me.get("accessStopped").asBoolean()).isFalse();
        assertThat(school.events())
                .containsExactly(
                        "INVITED ACCOUNTANT@" + ESTABLISHMENT_A1, "INVITATION_ACCEPTED ACCOUNTANT@" + ESTABLISHMENT_A1);
        assertThat(school.count(
                        "SELECT count(*) FROM staff_access_event WHERE action = 'INVITATION_ACCEPTED'"
                                + " AND user_id = ? AND actor_user_id = ? AND invitation_id = ?",
                        inviteeId(),
                        inviteeId(),
                        invitation))
                .isEqualTo(1);
    }

    // AC-21: all the schools replaces the single one
    @Test
    void accept_allSchoolsByMemberOfOneSchool_replacesIt() {
        String token = token(school.invite(OWNER_A, SECRETARY_A1.email(), "SECRETARY", null));

        assertThat(accept(token, SECRETARY_A1)).hasStatus(HttpStatus.OK);

        assertThat(school.activeAccesses(SECRETARY_A1.id())).containsExactly("SECRETARY@all");
    }

    // AC-19: the director who sent it was stopped (here without the cancel of AC-25, the second barrier)
    @Test
    void accept_senderStopped_409NothingWritten() {
        String token = token(school.invite(DIRECTOR_A1, INVITEE.email(), "SECRETARY", ESTABLISHMENT_A1));
        fixture.revokeMembership(MEMBERSHIP_DIRECTOR_A1);

        assertProblem(accept(token, INVITEE), HttpStatus.CONFLICT, "invitation.noLongerValid");

        assertThat(school.activeAccesses(inviteeId())).isEmpty();
        assertThat(school.count("SELECT count(*) FROM invitation WHERE status = 'PENDING'"))
                .isEqualTo(1);
        assertThat(school.events()).containsExactly("INVITED SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(fixture.auditRows("invitation.accepted"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "denied")
                        .containsEntry("error_code", "invitation.noLongerValid"));
    }

    // AC-19: the sender still works here, but no longer in this school
    @Test
    void accept_senderMovedToAnotherSchool_409() {
        String token = token(school.invite(DIRECTOR_A1, INVITEE.email(), "SECRETARY", ESTABLISHMENT_A1));
        fixture.revokeMembership(MEMBERSHIP_DIRECTOR_A1);
        school.access(ORG_A, DIRECTOR_A1, "DIRECTOR", ESTABLISHMENT_A2);

        assertProblem(accept(token, INVITEE), HttpStatus.CONFLICT, "invitation.noLongerValid");
    }

    // AC-19: sent again by somebody who may, the invitation works
    @Test
    void accept_resentByOwnerAfterSenderStopped_accepted() {
        UUID id = school.invited(DIRECTOR_A1, INVITEE.email(), "SECRETARY", ESTABLISHMENT_A1);
        fixture.revokeMembership(MEMBERSHIP_DIRECTOR_A1);
        String token = token(school.resend(OWNER_A, id));

        assertThat(accept(token, INVITEE)).hasStatus(HttpStatus.OK);
    }

    // AC-12: only the invited person learns that their account belongs to another organization; AC-31: not the owner
    @Test
    void accept_staffOfAnotherOrganization_409AndNothingInTheHistory() {
        String token = token(school.invite(OWNER_A, SECRETARY_B.email(), "SECRETARY", ESTABLISHMENT_A1));

        assertProblem(accept(token, SECRETARY_B), HttpStatus.CONFLICT, "invitation.accountInOtherOrganization");

        assertThat(school.events()).containsExactly("INVITED SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(school.staff(OWNER_A).get("invitations").get(0).get("status").asString())
                .isEqualTo("PENDING");
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(token, "secretary.b"));
    }

    private MvcTestResult accept(String token, TestUser user) {
        return api.post("/api/v1/invitations/" + token + "/accept", null, user, null);
    }

    private static String token(MvcTestResult issued) {
        String url = Json.body(issued).get("invitationUrl").asString();
        return url.substring(url.lastIndexOf('/') + 1);
    }

    /** Created by their first call, so not the id of the test user. */
    private UUID inviteeId() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id FROM app_user WHERE keycloak_sub = ?")
                .param(INVITEE.sub())
                .query(UUID.class)
                .single());
    }
}
