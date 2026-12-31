package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StaffSchool.DIRECTOR_ALL;
import static com.myschool.testsupport.StaffSchool.accesses;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_A;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.StaffDirectory;
import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.function.Supplier;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-107 AC-20 to AC-28: add, change, remove and stop accesses. */
@TenantIsolationTest
@RequiredArgsConstructor
class StaffAccessIT {

    private static final String AT_1 = "@" + ESTABLISHMENT_A1;
    private static final String AT_2 = "@" + ESTABLISHMENT_A2;
    private static final UUID SECRETARY = SECRETARY_A1.id();

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final StaffDirectory staffDirectory;

    private StaffSchool school;
    private ApiCalls api;

    @BeforeEach
    void setUp() {
        school = new StaffSchool(fixture, mvc).reset().withDirectorOfAll();
        api = new ApiCalls(mvc, fixture);
    }

    // AC-20 + AC-29: one more access, both traces, no e-mail
    @Test
    void add_owner_accessGiven() {
        MvcTestResult result = school.add(OWNER_A, SECRETARY, "ACCOUNTANT", ESTABLISHMENT_A2);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        assertThat(accesses(Json.body(result))).containsExactly("SECRETARY" + AT_1, "ACCOUNTANT" + AT_2);
        assertThat(school.events()).containsExactly("ACCESS_ADDED ACCOUNTANT" + AT_2);
        assertThat(fixture.auditRows("staff.accessAdded"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "ok")
                        .containsEntry("actor_user_id", OWNER_A.id())
                        .containsEntry("target_type", "MEMBERSHIP")
                        .containsEntry("context_id", SECRETARY));
        assertThat(fixture.emails().messages()).isEmpty();
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of("Secretary A1", "secretary.a1"));
    }

    // AC-20: rights before and after
    @Test
    void writes_roleOrPlaceNotAllowed_403() {
        UUID everywhere = school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", null);

        assertRefused(school.add(DIRECTOR_A1, SECRETARY, "SECRETARY", ESTABLISHMENT_A2));
        assertRefused(school.add(DIRECTOR_A1, SECRETARY, "SECRETARY", null));
        assertRefused(school.add(DIRECTOR_A1, SECRETARY, "DIRECTOR", ESTABLISHMENT_A1));
        assertRefused(school.add(DIRECTOR_ALL, SECRETARY, "DIRECTOR", null));
        assertRefused(school.change(DIRECTOR_A1, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "SECRETARY", ESTABLISHMENT_A2));
        // decision 1: seen through all the schools, but not theirs to change
        assertRefused(school.change(DIRECTOR_A1, SECRETARY, everywhere, 0, "ACCOUNTANT", ESTABLISHMENT_A1));
        assertRefused(school.remove(DIRECTOR_A1, SECRETARY, everywhere, 0));

        assertThat(school.activeAccesses(SECRETARY)).containsExactly("ACCOUNTANT@all", "SECRETARY" + AT_1);
        assertThat(school.events()).isEmpty();
    }

    // AC-20 / AC-4: an access of another school answers like an unknown one
    @Test
    void writes_accessOutOfSight_404() {
        UUID elsewhere = school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", ESTABLISHMENT_A2);

        for (UUID accessId : List.of(elsewhere, UUID.randomUUID())) {
            assertProblem(
                    school.remove(DIRECTOR_A1, SECRETARY, accessId, 0), HttpStatus.NOT_FOUND, "staff.memberNotFound");
        }
        assertProblem(
                school.add(DIRECTOR_A1, OWNER_A.id(), "SECRETARY", ESTABLISHMENT_A1),
                HttpStatus.NOT_FOUND,
                "staff.memberNotFound");
        assertProblem(
                school.add(OWNER_A, SECRETARY, "ACCOUNTANT", ESTABLISHMENT_B1),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
    }

    // AC-20: the access is replaced (new id), the old row is kept stopped
    @Test
    void change_roleAndPlace_replaced() {
        MvcTestResult result =
                school.change(OWNER_A, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "ACCOUNTANT", ESTABLISHMENT_A2);

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode after = Json.body(result);
        assertThat(accesses(after)).containsExactly("ACCOUNTANT" + AT_2);
        assertThat(after.get("accesses").get(0).get("id").asString()).isNotEqualTo(MEMBERSHIP_SECRETARY_A1.toString());
        assertThat(school.events()).containsExactly("ACCESS_CHANGED ACCOUNTANT" + AT_2);
        assertThat(fixture.auditRows("staff.accessChanged"))
                .singleElement()
                .satisfies(audit -> assertThat(audit).containsEntry("target_id", MEMBERSHIP_SECRETARY_A1));

        // and back: the stopped row wakes up, no duplicate
        JsonNode access = after.get("accesses").get(0);
        JsonNode back = Json.body(school.change(
                OWNER_A,
                SECRETARY,
                UUID.fromString(access.get("id").asString()),
                access.get("version").asLong(),
                "SECRETARY",
                ESTABLISHMENT_A1));
        assertThat(back.get("accesses").get(0).get("id").asString()).isEqualTo(MEMBERSHIP_SECRETARY_A1.toString());
        assertThat(school.count("SELECT count(*) FROM membership WHERE user_id = ?", SECRETARY))
                .isEqualTo(2);
    }

    // AC-21
    @Test
    void add_allSchools_replacesSingleSchoolsOfThisRole() {
        school.access(ORG_A, SECRETARY_A1, "SECRETARY", ESTABLISHMENT_A2);
        school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", ESTABLISHMENT_A2);

        assertThat(school.add(DIRECTOR_ALL, SECRETARY, "SECRETARY", null)).hasStatus(HttpStatus.CREATED);

        assertThat(school.activeAccesses(SECRETARY)).containsExactly("ACCOUNTANT" + AT_2, "SECRETARY@all");
        assertThat(fixture.auditRows("staff.accessStopped")).hasSize(2);
    }

    // AC-21: one school to all the schools, by a change
    @Test
    void change_toAllSchools_replacesTheOthersToo() {
        school.access(ORG_A, SECRETARY_A1, "SECRETARY", ESTABLISHMENT_A2);

        assertThat(school.change(OWNER_A, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "SECRETARY", null))
                .hasStatus(HttpStatus.OK);

        assertThat(school.activeAccesses(SECRETARY)).containsExactly("SECRETARY@all");
    }

    // AC-21
    @Test
    void addAndChange_alreadyCovered_409() {
        UUID everywhere = school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", null);

        assertExists(school.add(OWNER_A, SECRETARY, "SECRETARY", ESTABLISHMENT_A1));
        assertExists(school.add(OWNER_A, SECRETARY, "ACCOUNTANT", ESTABLISHMENT_A2));
        assertExists(school.add(OWNER_A, SECRETARY, "ACCOUNTANT", null));
        assertExists(school.change(OWNER_A, SECRETARY, everywhere, 0, "ACCOUNTANT", null));
        assertExists(school.change(OWNER_A, SECRETARY, everywhere, 0, "SECRETARY", ESTABLISHMENT_A1));

        // refused after the old one was stopped in the transaction: nothing is lost
        assertThat(school.activeAccesses(SECRETARY)).containsExactly("ACCOUNTANT@all", "SECRETARY" + AT_1);
    }

    // F-111 AC-2
    @Test
    void addAndChange_teacherForAllSchools_403() {
        assertRefused(school.add(OWNER_A, SECRETARY_A1.id(), "TEACHER", null));
        assertRefused(school.change(OWNER_A, SECRETARY_A1.id(), MEMBERSHIP_SECRETARY_A1, 0, "TEACHER", null));

        assertThat(school.activeAccesses(SECRETARY_A1.id())).containsExactly("SECRETARY@" + ESTABLISHMENT_A1);
    }

    // F-111 AC-1, AC-2: two schools are two accesses; both are stopped together
    @Test
    void add_teacherInTwoSchools_thenStop() {
        assertThat(school.add(OWNER_A, SECRETARY_A1.id(), "TEACHER", ESTABLISHMENT_A1))
                .hasStatus(HttpStatus.CREATED);
        assertThat(school.add(OWNER_A, SECRETARY_A1.id(), "TEACHER", ESTABLISHMENT_A2))
                .hasStatus(HttpStatus.CREATED);
        assertThat(school.activeAccesses(SECRETARY_A1.id())).hasSize(3);

        assertThat(school.stop(OWNER_A, SECRETARY_A1.id())).hasStatus(HttpStatus.OK);

        assertThat(school.activeAccesses(SECRETARY_A1.id())).isEmpty();
    }

    // AC-20: from all the schools to one
    @Test
    void change_allSchoolsToOne_ok() {
        UUID everywhere = school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", null);

        assertThat(school.change(OWNER_A, SECRETARY, everywhere, 0, "ACCOUNTANT", ESTABLISHMENT_A2))
                .hasStatus(HttpStatus.OK);
        assertThat(school.activeAccesses(SECRETARY)).containsExactly("ACCOUNTANT" + AT_2, "SECRETARY" + AT_1);
    }

    // AC-20
    @Test
    void remove_oneOfTwo_theOtherStays() {
        school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", ESTABLISHMENT_A2);

        MvcTestResult result = school.remove(DIRECTOR_A1, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0);

        assertThat(result).hasStatus(HttpStatus.OK);
        assertThat(school.activeAccesses(SECRETARY)).containsExactly("ACCOUNTANT" + AT_2);
        assertThat(school.events()).containsExactly("ACCESS_STOPPED SECRETARY" + AT_1);
    }

    // AC-22: everything for an owner, what they may manage for a director; one audit row per access
    @Test
    void stop_everyAccessTheCallerMayManage() {
        school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", ESTABLISHMENT_A1);
        school.access(ORG_A, SECRETARY_A1, "SECRETARY", ESTABLISHMENT_A2);

        assertThat(school.stop(DIRECTOR_A1, SECRETARY)).hasStatus(HttpStatus.OK);
        assertThat(school.activeAccesses(SECRETARY)).containsExactly("SECRETARY" + AT_2);
        assertThat(fixture.auditRows("staff.accessStopped")).hasSize(2);

        assertThat(school.stop(OWNER_A, SECRETARY)).hasStatus(HttpStatus.OK);
        assertThat(school.activeAccesses(SECRETARY)).isEmpty();
        assertProblem(school.stop(OWNER_A, SECRETARY), HttpStatus.CONFLICT, "staff.accessStopped");
    }

    // AC-23: the very next request, although the rights were in the cache; then only /me, which says why
    @Test
    void stop_nextRequestRefusedAndMeSaysStopped() {
        String years = ApiCalls.years(ESTABLISHMENT_A1);
        assertThat(api.get(years, SECRETARY_A1, ORG_A)).hasStatus(HttpStatus.OK);
        assertThat(Json.body(api.get("/api/v1/me", SECRETARY_A1, ORG_A))
                        .get("accessStopped")
                        .asBoolean())
                .isFalse();

        school.stop(OWNER_A, SECRETARY);

        assertProblem(api.get(years, SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "tenant.forbidden");
        JsonNode me = Json.body(api.get("/api/v1/me", SECRETARY_A1, ORG_A));
        assertThat(me.get("accessStopped").asBoolean()).isTrue();
        assertThat(me.get("activeTenant").isNull()).isTrue();
        assertThat(me.get("roles")).isEmpty();
    }

    // AC-23: a changed access too
    @Test
    void change_nextRequestFollowsTheNewPlace() {
        assertThat(api.get(ApiCalls.years(ESTABLISHMENT_A1), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.OK);

        school.change(OWNER_A, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "SECRETARY", ESTABLISHMENT_A2);

        assertThat(api.get(ApiCalls.years(ESTABLISHMENT_A1), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.FORBIDDEN);
        assertThat(api.get(ApiCalls.years(ESTABLISHMENT_A2), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.OK);
    }

    // AC-23: an account that never had an access is not "stopped"
    @Test
    void me_neverHadAccess_notStopped() {
        JsonNode me = Json.body(api.get("/api/v1/me", StaffSchool.person("nobody", "Nobody"), null));

        assertThat(me.get("accessStopped").asBoolean()).isFalse();
    }

    // AC-24
    @Test
    void writes_onOneself_409() {
        UUID me = OWNER_A.id();
        for (MvcTestResult result : List.of(
                school.add(OWNER_A, me, "SECRETARY", null),
                school.change(OWNER_A, me, MEMBERSHIP_OWNER_A, 0, "SECRETARY", null),
                school.remove(OWNER_A, me, MEMBERSHIP_OWNER_A, 0),
                school.stop(OWNER_A, me),
                school.stop(DIRECTOR_A1, DIRECTOR_A1.id()))) {
            assertProblem(result, HttpStatus.CONFLICT, "staff.ownAccess");
        }
    }

    // AC-24: an owner is managed by MySchool
    @Test
    void writes_onAnOwner_403() {
        TestUser other = StaffSchool.person("owner.two", "Owner Two");
        school.create(other);
        UUID access = school.access(ORG_A, other, "OWNER", null);

        assertRefused(school.add(OWNER_A, other.id(), "SECRETARY", null));
        assertRefused(school.change(OWNER_A, other.id(), access, 0, "SECRETARY", null));
        assertRefused(school.remove(OWNER_A, other.id(), access, 0));
        assertRefused(school.stop(OWNER_A, other.id()));
        assertThat(school.activeAccesses(other.id())).containsExactly("OWNER@all");
    }

    // AC-25: the invitations a stopped director sent are cancelled, and the answer before said how many
    @Test
    void stop_director_theirPendingInvitationsCancelled() {
        school.invited(DIRECTOR_A1, "one@example.tn", "SECRETARY", ESTABLISHMENT_A1);
        school.invited(DIRECTOR_A1, "two@example.tn", "ACCOUNTANT", ESTABLISHMENT_A1);
        UUID ofOwner = school.invited(OWNER_A, "three@example.tn", "SECRETARY", ESTABLISHMENT_A1);
        assertThat(Json.body(school.member(OWNER_A, DIRECTOR_A1.id()))
                        .get("pendingInvitations")
                        .asInt())
                .isEqualTo(2);

        assertThat(school.stop(OWNER_A, DIRECTOR_A1.id())).hasStatus(HttpStatus.OK);

        assertThat(pending()).containsExactly(ofOwner);
        assertThat(school.events())
                .filteredOn(event -> event.startsWith("INVITATION_CANCELLED"))
                .hasSize(2);
        assertThat(fixture.auditRows("invitation.revoked"))
                .hasSize(2)
                .allSatisfy(audit -> assertThat(audit).containsEntry("actor_user_id", OWNER_A.id()));
    }

    // AC-25: after a change, only what the director may no longer send
    @Test
    void change_directorPlace_onlyUnsendableInvitationsCancelled() {
        school.access(ORG_A, DIRECTOR_A1, "DIRECTOR", ESTABLISHMENT_A2);
        school.invited(DIRECTOR_A1, "one@example.tn", "SECRETARY", ESTABLISHMENT_A1);
        UUID kept = school.invited(DIRECTOR_A1, "two@example.tn", "SECRETARY", ESTABLISHMENT_A2);

        school.change(OWNER_A, DIRECTOR_A1.id(), MEMBERSHIP_DIRECTOR_A1, 0, "ACCOUNTANT", ESTABLISHMENT_A1);

        assertThat(pending()).containsExactly(kept);
    }

    // AC-26: payments, receipts and every Historique read the name here
    @Test
    void stop_nameStaysKnownToTheSchool() {
        school.stop(OWNER_A, SECRETARY);

        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> staffDirectory.describe(List.of(SECRETARY)))
                        .get(SECRETARY)
                        .displayName())
                .isEqualTo("Secretary A1");
    }

    // AC-27: given back, by a director in their own school too
    @Test
    void add_afterStop_accessGivenBack() {
        school.stop(OWNER_A, SECRETARY);

        MvcTestResult result = school.add(DIRECTOR_A1, SECRETARY, "SECRETARY", ESTABLISHMENT_A1);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        assertThat(Json.body(result).get("stopped").isNull()).isTrue();
        assertThat(api.get(ApiCalls.years(ESTABLISHMENT_A1), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.OK);
        assertThat(school.count("SELECT count(*) FROM membership WHERE user_id = ?", SECRETARY))
                .isEqualTo(1);
    }

    // AC-27: joined another organization since: refused, and the answer does not say why
    @Test
    void add_accountNowInAnotherOrganization_409WithoutReason() throws Exception {
        school.stop(OWNER_A, SECRETARY);
        school.access(ORG_B, SECRETARY_A1, "SECRETARY", ESTABLISHMENT_B1);

        MvcTestResult result = school.add(OWNER_A, SECRETARY, "SECRETARY", ESTABLISHMENT_A1);

        assertProblem(result, HttpStatus.CONFLICT, "staff.accountUnavailable");
        assertThat(result.getResponse().getContentAsString()).doesNotContainIgnoringCase("organization", "bound");
        assertThat(school.activeAccesses(SECRETARY)).containsExactly("SECRETARY@" + ESTABLISHMENT_B1);
    }

    // AC-28: a stale page
    @Test
    void changeAndRemove_staleVersionOrStoppedAccess_409() {
        assertProblem(
                school.remove(OWNER_A, SECRETARY, MEMBERSHIP_SECRETARY_A1, 7),
                HttpStatus.CONFLICT,
                "resource.conflict");
        school.change(OWNER_A, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "ACCOUNTANT", ESTABLISHMENT_A1);
        assertProblem(
                school.change(OWNER_A, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "SECRETARY", ESTABLISHMENT_A2),
                HttpStatus.CONFLICT,
                "resource.conflict");
    }

    // AC-28: two people, the same access, the same moment
    @RepeatedTest(3)
    void change_twoAtTheSameMoment_second409NothingLost() {
        List<Integer> statuses = together(
                () -> school.change(OWNER_A, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "ACCOUNTANT", ESTABLISHMENT_A1),
                () -> school.change(
                        DIRECTOR_ALL, SECRETARY, MEMBERSHIP_SECRETARY_A1, 0, "SECRETARY", ESTABLISHMENT_A2));

        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        assertThat(school.activeAccesses(SECRETARY)).hasSize(1);
        assertThat(school.events()).hasSize(1);
    }

    // AC-28 / AC-21: the row added by the first is seen by the second, although it waited on the older rows
    @RepeatedTest(3)
    void add_sameAccessAtTheSameMoment_second409() {
        List<Integer> statuses = together(
                () -> school.add(OWNER_A, SECRETARY, "ACCOUNTANT", ESTABLISHMENT_A2),
                () -> school.add(DIRECTOR_ALL, SECRETARY, "ACCOUNTANT", null));

        // all the schools first: the single one is refused; the single one first: it is replaced
        assertThat(school.activeAccesses(SECRETARY)).containsExactly("ACCOUNTANT@all", "SECRETARY" + AT_1);
        assertThat(statuses).contains(201);
    }

    private List<Integer> together(Supplier<MvcTestResult> first, Supplier<MvcTestResult> second) {
        CyclicBarrier start = new CyclicBarrier(2);
        return Stream.of(first, second)
                .map(call -> CompletableFuture.supplyAsync(() -> {
                    try {
                        start.await();
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                    return call.get().getResponse().getStatus();
                }))
                .toList()
                .stream()
                .map(CompletableFuture::join)
                .toList();
    }

    private List<UUID> pending() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id FROM invitation WHERE status = 'PENDING'")
                .query(UUID.class)
                .list());
    }

    private static void assertRefused(MvcTestResult result) {
        assertProblem(result, HttpStatus.FORBIDDEN, "staff.accessNotAllowed");
    }

    private static void assertExists(MvcTestResult result) {
        assertProblem(result, HttpStatus.CONFLICT, "staff.accessExists");
    }
}
