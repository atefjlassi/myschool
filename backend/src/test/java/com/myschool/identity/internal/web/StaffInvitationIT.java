package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.shared.mail.EmailMessage;
import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-107 AC-7 to AC-15: invitations sent by a school. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class StaffInvitationIT {

    private static final String EMAIL = "new.secretary@example.tn";
    private static final Instant NOW = Instant.now();

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    @MockitoBean
    private KeycloakUserAdminClient keycloak;

    private StaffSchool school;

    @BeforeEach
    void setUp() {
        clock.set(NOW);
        school = new StaffSchool(fixture, mvc).reset().withDirectorOfAll();
    }

    // AC-7: stored for 7 days, e-mailed in the language, link once; AC-29: both traces, ids only
    @Test
    void invite_owner_storedMailedAndLinkReturnedOnce() {
        MvcTestResult result = new ApiCalls(mvc, fixture)
                .post(
                        StaffSchool.INVITATIONS,
                        Map.of(
                                "email",
                                " New.Secretary@Example.TN".strip(),
                                "role",
                                "SECRETARY",
                                "establishmentId",
                                ESTABLISHMENT_A1,
                                "language",
                                "ar"),
                        OWNER_A,
                        ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        JsonNode invitation = body.get("invitation");
        assertThat(body.get("emailDelivery").asString()).isEqualTo("SENT");
        assertThat(invitation.get("email").asString()).isEqualTo(EMAIL);
        assertThat(invitation.get("status").asString()).isEqualTo("PENDING");
        assertThat(invitation.get("manageable").asBoolean()).isTrue();
        assertThat(StaffSchool.place(invitation)).isEqualTo("SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(OffsetDateTime.parse(invitation.get("expiresAt").asString()).toInstant())
                .isBetween(
                        NOW.plus(Duration.ofDays(7)).minusSeconds(1),
                        NOW.plus(Duration.ofDays(7)).plusSeconds(1));

        String url = body.get("invitationUrl").asString();
        String token = url.substring(url.lastIndexOf('/') + 1);
        UUID id = UUID.fromString(invitation.get("id").asString());
        assertThat(InvitationFixture.row(fixture, id))
                .containsEntry("token_hash", InvitationFixture.hash(token))
                .containsEntry("establishment_id", ESTABLISHMENT_A1)
                .containsEntry("sent_by", OWNER_A.id());
        EmailMessage email = fixture.emails().last();
        assertThat(email.to()).isEqualTo(EMAIL);
        assertThat(email.htmlBody()).contains("dir=\"rtl\"", url, "الكاتب").doesNotContain("SECRETARY");

        assertThat(school.events()).containsExactly("INVITED SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(fixture.auditRows("invitation.sent"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "ok")
                        .containsEntry("actor_user_id", OWNER_A.id())
                        .containsEntry("platform_scope", false)
                        .containsEntry("tenant_id", ORG_A)
                        .containsEntry("target_id", id));
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(token, "new.secretary"));
        assertThat(school.staff(OWNER_A).toString()).doesNotContain(token);
    }

    // AC-8: refused, nothing stored nor sent
    @Test
    void invite_roleOrPlaceNotAllowed_403NothingStored() {
        assertRefused(school.invite(DIRECTOR_A1, EMAIL, "DIRECTOR", ESTABLISHMENT_A1));
        assertRefused(school.invite(DIRECTOR_A1, EMAIL, "SECRETARY", ESTABLISHMENT_A2));
        assertRefused(school.invite(DIRECTOR_A1, EMAIL, "SECRETARY", null));
        assertRefused(school.invite(StaffSchool.DIRECTOR_ALL, EMAIL, "DIRECTOR", null));

        assertThat(school.count("SELECT count(*) FROM invitation")).isZero();
        assertThat(school.events()).isEmpty();
        assertThat(fixture.emails().messages()).isEmpty();
        assertThat(fixture.auditRows("invitation.sent"))
                .hasSize(4)
                .allSatisfy(audit -> assertThat(audit)
                        .containsEntry("outcome", "denied")
                        .containsEntry("error_code", "staff.accessNotAllowed"));
    }

    // AC-8: OWNER is not a role of this endpoint
    @Test
    void invite_owner_400() {
        assertThat(school.invite(OWNER_A, EMAIL, "OWNER", null)).hasStatus(HttpStatus.BAD_REQUEST);
    }

    // F-111 AC-1: by an owner or the director of the school, with the name of the role in the e-mail
    @Test
    void invite_teacherForOneSchool_sent() {
        assertThat(school.invite(OWNER_A, "t1@example.tn", "TEACHER", ESTABLISHMENT_A2))
                .hasStatus(HttpStatus.CREATED);
        assertThat(school.invite(DIRECTOR_A1, "t2@example.tn", "TEACHER", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.CREATED);
        assertThat(fixture.emails().last().htmlBody()).contains("enseignant").doesNotContain("TEACHER");
        // The clock is stopped: both events have the same time
        assertThat(school.events())
                .containsExactlyInAnyOrder(
                        "INVITED TEACHER@" + ESTABLISHMENT_A2, "INVITED TEACHER@" + ESTABLISHMENT_A1);
    }

    // F-111 AC-2, AC-3: never all the schools, also for an owner; a director only for their school
    @Test
    void invite_teacherForAllSchoolsOrAnotherSchool_403NothingStored() {
        assertRefused(school.invite(OWNER_A, EMAIL, "TEACHER", null));
        assertRefused(school.invite(StaffSchool.DIRECTOR_ALL, EMAIL, "TEACHER", null));
        assertRefused(school.invite(DIRECTOR_A1, EMAIL, "TEACHER", null));
        assertRefused(school.invite(DIRECTOR_A1, EMAIL, "TEACHER", ESTABLISHMENT_A2));

        assertThat(school.count("SELECT count(*) FROM invitation")).isZero();
    }

    @Test
    void invite_directors_onlyWhatTheyMayGive() {
        assertThat(school.invite(DIRECTOR_A1, "a@example.tn", "ACCOUNTANT", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.CREATED);
        assertThat(school.invite(StaffSchool.DIRECTOR_ALL, "b@example.tn", "SECRETARY", null))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC-9
    @Test
    void invite_schoolOfAnotherOrganizationOrUnknown_404() {
        assertProblem(
                school.invite(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_B1),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertProblem(
                school.invite(OWNER_A, EMAIL, "SECRETARY", UUID.randomUUID()),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
    }

    // AC-10: same role in this place, or in all the schools; another role or a wider place is not "already"
    @Test
    void invite_alreadyMember_409() {
        String secretary = SECRETARY_A1.email();
        assertProblem(
                school.invite(OWNER_A, secretary, "SECRETARY", ESTABLISHMENT_A1),
                HttpStatus.CONFLICT,
                "invitation.alreadyMember");
        assertThat(school.invite(OWNER_A, secretary, "ACCOUNTANT", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.CREATED);
        assertThat(school.invite(OWNER_A, secretary, "SECRETARY", null)).hasStatus(HttpStatus.CREATED);

        assertProblem(
                school.invite(OWNER_A, StaffSchool.DIRECTOR_ALL.email(), "DIRECTOR", ESTABLISHMENT_A2),
                HttpStatus.CONFLICT,
                "invitation.alreadyMember");
    }

    // AC-11: same e-mail and role in the organization, also for another school
    @Test
    void invite_alreadyPendingForAnotherSchool_409() {
        school.invite(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_A2);

        assertProblem(
                school.invite(DIRECTOR_A1, EMAIL, "SECRETARY", ESTABLISHMENT_A1),
                HttpStatus.CONFLICT,
                "invitation.alreadyPending");
        assertThat(school.invite(OWNER_A, EMAIL, "ACCOUNTANT", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC-12 / ADR-0013 §3.4: the staff of another organization is invited like anybody, Keycloak is not asked
    @Test
    void invite_emailOfAnotherOrganization_sameAnswerAsAnybody() {
        JsonNode other = Json.body(school.invite(OWNER_A, OWNER_B.email(), "SECRETARY", ESTABLISHMENT_A1));
        JsonNode anybody = Json.body(school.invite(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_A1));

        assertThat(other.get("emailDelivery")).isEqualTo(anybody.get("emailDelivery"));
        assertThat(other.propertyNames()).isEqualTo(anybody.propertyNames());
        assertThat(fixture.emails().messages()).hasSize(2);
        verifyNoInteractions(keycloak);
    }

    // AC-13: the invitation is kept
    @Test
    void invite_emailFails_keptWithFailedDelivery() {
        fixture.emails().failAll();

        JsonNode body = Json.body(school.invite(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_A1));

        assertThat(body.get("emailDelivery").asString()).isEqualTo("FAILED");
        assertThat(body.get("invitationUrl").asString()).contains("/fr/invitations/");
        assertThat(school.count("SELECT count(*) FROM invitation WHERE status = 'PENDING'"))
                .isEqualTo(1);
    }

    // AC-14: new link, 7 new days, the old link dies, the caller becomes the sender
    @Test
    void resend_expired_newLinkAndSender() {
        JsonNode first = Json.body(school.invite(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_A1));
        UUID id = UUID.fromString(first.get("invitation").get("id").asString());
        clock.set(NOW.plus(Duration.ofDays(8)));
        assertThat(school.staff(DIRECTOR_A1)
                        .get("invitations")
                        .get(0)
                        .get("status")
                        .asString())
                .isEqualTo("EXPIRED");

        MvcTestResult result = school.resend(DIRECTOR_A1, id);

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        assertThat(body.get("invitation").get("status").asString()).isEqualTo("PENDING");
        assertThat(body.get("invitationUrl")).isNotEqualTo(first.get("invitationUrl"));
        assertThat(InvitationFixture.row(fixture, id))
                .containsEntry("sent_by", DIRECTOR_A1.id())
                .containsEntry("sent_count", 2);
        String oldUrl = first.get("invitationUrl").asString();
        assertThat(mvc.get()
                        .uri("/api/v1/invitations/{token}", oldUrl.substring(oldUrl.lastIndexOf('/') + 1))
                        .exchange())
                .hasStatus(HttpStatus.NOT_FOUND);
        assertThat(school.events()).last().isEqualTo("INVITATION_RESENT SECRETARY@" + ESTABLISHMENT_A1);
    }

    // AC-14: cancel, once
    @Test
    void revoke_pending_cancelledOnce() {
        UUID id = school.invited(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_A1);

        MvcTestResult result = school.revoke(DIRECTOR_A1, id);

        assertThat(result).hasStatus(HttpStatus.OK);
        assertThat(Json.body(result).get("status").asString()).isEqualTo("REVOKED");
        assertProblem(school.revoke(OWNER_A, id), HttpStatus.CONFLICT, "invitation.notPending");
        assertProblem(school.resend(OWNER_A, id), HttpStatus.CONFLICT, "invitation.notPending");
        assertThat(school.staff(OWNER_A).get("invitations")).isEmpty();
        assertThat(school.events()).contains("INVITATION_CANCELLED SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(fixture.auditRows("invitation.revoked"))
                .extracting(audit -> audit.get("outcome"))
                .containsExactlyInAnyOrder("ok", "error");
    }

    // AC-14: rights of the table: out of sight 404, visible but not mine 403
    @Test
    void resendAndRevoke_notMine_404Or403() {
        UUID otherSchool = school.invited(OWNER_A, "a@example.tn", "SECRETARY", ESTABLISHMENT_A2);
        UUID director = school.invited(OWNER_A, "b@example.tn", "DIRECTOR", ESTABLISHMENT_A1);
        UUID allSchools = school.invited(OWNER_A, "c@example.tn", "SECRETARY", null);

        for (UUID hidden : List.of(otherSchool, director)) {
            assertProblem(school.resend(DIRECTOR_A1, hidden), HttpStatus.NOT_FOUND, "invitation.notFound");
            assertProblem(school.revoke(DIRECTOR_A1, hidden), HttpStatus.NOT_FOUND, "invitation.notFound");
        }
        assertRefused(school.resend(DIRECTOR_A1, allSchools));
        assertRefused(school.revoke(DIRECTOR_A1, allSchools));
    }

    // AC-15, F-111 AC-5: 100 e-mails an hour, new and repeated together, then the time to wait
    @Test
    void invite_moreThan100InAnHour_429WithRetryAfter() {
        UUID id = null;
        for (int i = 0; i < 99; i++) {
            id = school.invited(OWNER_A, "p" + i + "@example.tn", "TEACHER", ESTABLISHMENT_A1);
        }
        assertThat(school.resend(OWNER_A, id)).hasStatus(HttpStatus.OK);
        clock.set(NOW.plus(Duration.ofMinutes(20)));

        MvcTestResult refused = school.invite(DIRECTOR_A1, EMAIL, "SECRETARY", ESTABLISHMENT_A1);
        assertProblem(refused, HttpStatus.TOO_MANY_REQUESTS, "request.rateLimited");
        assertThat(Long.parseLong(refused.getResponse().getHeader("Retry-After")))
                .isBetween(2395L, 2405L);
        assertProblem(school.resend(OWNER_A, id), HttpStatus.TOO_MANY_REQUESTS, "request.rateLimited");
        assertThat(fixture.emails().messages()).hasSize(100);

        clock.set(NOW.plus(Duration.ofMinutes(61)));
        assertThat(school.invite(DIRECTOR_A1, EMAIL, "SECRETARY", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC-24: nobody gives themself an access by e-mail
    @Test
    void invite_ownEmail_409() {
        assertProblem(
                school.invite(DIRECTOR_A1, DIRECTOR_A1.email().toUpperCase(), "ACCOUNTANT", ESTABLISHMENT_A1),
                HttpStatus.CONFLICT,
                "staff.ownAccess");
    }

    // AC-33
    @Test
    void invite_suspendedOrganization_403() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertProblem(
                school.invite(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_A1),
                HttpStatus.FORBIDDEN,
                "organization.suspended");
    }

    // ADR-0028 §7: the console neither lists nor touches the invitations of a school, and a school not the owners'
    @Test
    void consoleAndSchool_eachOnlyTheirInvitations() {
        UUID staff = school.invited(OWNER_A, EMAIL, "SECRETARY", ESTABLISHMENT_A1);
        UUID owner = InvitationFixture.pending(fixture, ORG_A, "owner2@example.tn", "fr")
                .id();
        ApiCalls api = new ApiCalls(mvc, fixture);
        String console = "/api/v1/platform/organizations/" + ORG_A + "/invitations";

        JsonNode page = Json.body(api.get(console, PLATFORM_ADMIN, null));
        assertThat(page.get("page").get("totalElements").asInt()).isEqualTo(1);
        assertThat(page.get("content").get(0).get("id").asString()).isEqualTo(owner.toString());
        for (String action : List.of("/resend", "/revoke")) {
            assertProblem(
                    api.post(console + "/" + staff + action, null, PLATFORM_ADMIN, null),
                    HttpStatus.NOT_FOUND,
                    "invitation.notFound");
            assertProblem(
                    api.post(StaffSchool.INVITATIONS + "/" + owner + action, null, OWNER_A, ORG_A),
                    HttpStatus.NOT_FOUND,
                    "invitation.notFound");
        }
        assertThat(school.staff(OWNER_A).get("invitations")).hasSize(1);
    }

    private static void assertRefused(MvcTestResult result) {
        assertProblem(result, HttpStatus.FORBIDDEN, "staff.accessNotAllowed");
    }
}
