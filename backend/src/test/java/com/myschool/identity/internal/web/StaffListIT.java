package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StaffSchool.DIRECTOR_ALL;
import static com.myschool.testsupport.StaffSchool.accesses;
import static com.myschool.testsupport.StaffSchool.find;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import com.myschool.testsupport.StaffSchool;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-107 AC-1 to AC-6, AC-33, and AC-5 / AC-34 for every operation of the tag {@code staff}. */
@TenantIsolationTest
@RequiredArgsConstructor
class StaffListIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StaffSchool school;

    @BeforeEach
    void setUp() {
        school = new StaffSchool(fixture, mvc).reset().withDirectorOfAll();
    }

    // AC-1: owners and office staff, by name; teachers and parents never
    @Test
    void staff_owner_everybodyWithTheirAccesses() {
        school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", null);

        JsonNode staff = school.staff(OWNER_A);

        assertThat(names(staff))
                .containsExactly("Accountant A1", "Director A1", "Director All", "Owner A", "Secretary A1");
        JsonNode secretary = find(staff, SECRETARY_A1);
        assertThat(secretary.get("email").asString()).isEqualTo(SECRETARY_A1.email());
        assertThat(accesses(secretary)).containsExactly("SECRETARY@" + ESTABLISHMENT_A1, "ACCOUNTANT@all");
        assertThat(secretary
                        .get("accesses")
                        .get(0)
                        .get("establishment")
                        .get("nameFr")
                        .asString())
                .isEqualTo("Alpha Primaire");
        assertThat(secretary.get("since").asString()).isNotBlank();
        assertThat(secretary.get("self").asBoolean()).isFalse();
        assertThat(secretary.get("stoppable").asBoolean()).isTrue();
        assertThat(secretary.get("stopped").isNull()).isTrue();
        JsonNode owner = find(staff, OWNER_A);
        assertThat(owner.get("self").asBoolean()).isTrue();
        assertThat(owner.get("stoppable").asBoolean()).isFalse();
        assertThat(owner.get("accesses").get(0).get("manageable").asBoolean()).isFalse();
    }

    // AC-1: no name typed at activation: the API says so, the page shows the e-mail
    @Test
    void staff_noTypedName_displayNameNull() {
        TestUser unnamed = StaffSchool.person("unnamed", "unnamed@test.local");
        school.create(unnamed);
        school.access(ORG_A, unnamed, "SECRETARY", ESTABLISHMENT_A1);

        JsonNode member = Json.body(school.member(OWNER_A, unnamed.id()));

        assertThat(member.get("displayName").isNull()).isTrue();
        assertThat(member.get("email").asString()).isEqualTo("unnamed@test.local");
    }

    // AC-2: pending and expired; not accepted nor cancelled
    @Test
    void staff_invitations_pendingAndExpiredOnly() {
        school.invited(OWNER_A, "pending@example.tn", "SECRETARY", ESTABLISHMENT_A1);
        UUID cancelled = school.invited(OWNER_A, "cancelled@example.tn", "SECRETARY", ESTABLISHMENT_A1);
        school.revoke(OWNER_A, cancelled);
        UUID expired = school.invited(OWNER_A, "expired@example.tn", "ACCOUNTANT", null);
        fixture.asOwner(() -> fixture.owner()
                .sql("UPDATE invitation SET expires_at = now() - interval '1 hour' WHERE id = ?")
                .param(expired)
                .update());
        UUID accepted = school.invited(OWNER_A, "accepted@example.tn", "SECRETARY", null);
        InvitationFixture.markAccepted(fixture, accepted, SECRETARY_A1.id());

        JsonNode invitations = school.staff(OWNER_A).get("invitations");

        assertThat(texts(invitations, "email")).containsExactly("expired@example.tn", "pending@example.tn");
        assertThat(texts(invitations, "status")).containsExactly("EXPIRED", "PENDING");
    }

    // AC-3: stopped people carry what they had, when and who; AC-1: they are no longer active
    @Test
    void staff_stoppedPerson_lastAccessesDateAndWho() {
        Instant before = Instant.now().minusSeconds(1);
        school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", ESTABLISHMENT_A2);
        school.stop(OWNER_A, SECRETARY_A1.id());

        JsonNode member = find(school.staff(OWNER_A), SECRETARY_A1);

        assertThat(member.get("accesses")).isEmpty();
        assertThat(member.get("stoppable").asBoolean()).isFalse();
        JsonNode stopped = member.get("stopped");
        assertThat(accesses(stopped))
                .containsExactly("SECRETARY@" + ESTABLISHMENT_A1, "ACCOUNTANT@" + ESTABLISHMENT_A2);
        assertThat(stopped.get("stoppedBy").asString()).isEqualTo("Owner A");
        assertThat(java.time.OffsetDateTime.parse(stopped.get("stoppedAt").asString())
                        .toInstant())
                .isAfter(before);
    }

    // AC-4: a director sees the office staff of their school, also through all the schools, and nothing else
    @Test
    void staff_directorOfOneSchool_onlyTheirSchool() {
        TestUser everywhere = StaffSchool.person("everywhere", "Everywhere");
        TestUser elsewhere = StaffSchool.person("elsewhere", "Elsewhere");
        school.create(everywhere);
        school.create(elsewhere);
        school.access(ORG_A, everywhere, "SECRETARY", null);
        school.access(ORG_A, elsewhere, "SECRETARY", ESTABLISHMENT_A2);
        // also works in the other school, and is a director there: neither is shown
        school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", ESTABLISHMENT_A2);
        school.access(ORG_A, SECRETARY_A1, "DIRECTOR", ESTABLISHMENT_A2);
        school.invited(OWNER_A, "here@example.tn", "SECRETARY", ESTABLISHMENT_A1);
        school.invited(OWNER_A, "all@example.tn", "ACCOUNTANT", null);
        school.invited(OWNER_A, "there@example.tn", "ACCOUNTANT", ESTABLISHMENT_A2);
        school.invited(OWNER_A, "boss@example.tn", "DIRECTOR", ESTABLISHMENT_A1);

        MvcTestResult result = school.get(DIRECTOR_A1, StaffSchool.STAFF);
        JsonNode staff = Json.body(result);

        assertThat(names(staff)).containsExactly("Accountant A1", "Everywhere", "Secretary A1");
        assertThat(accesses(find(staff, SECRETARY_A1))).containsExactly("SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(find(staff, everywhere)
                        .get("accesses")
                        .get(0)
                        .get("manageable")
                        .asBoolean())
                .isFalse();
        assertThat(find(staff, everywhere).get("stoppable").asBoolean()).isFalse();
        assertThat(texts(staff.get("invitations"), "email"))
                .containsExactlyInAnyOrder("all@example.tn", "here@example.tn");
        assertThat(staff.toString()).doesNotContain(ESTABLISHMENT_A2.toString(), "Alpha Collège", OWNER_A.email());
        assertProblem(school.member(DIRECTOR_A1, elsewhere.id()), HttpStatus.NOT_FOUND, "staff.memberNotFound");
        assertProblem(school.member(DIRECTOR_A1, OWNER_A.id()), HttpStatus.NOT_FOUND, "staff.memberNotFound");
    }

    // AC-4: stopped here by the director, still working in another school: looks stopped, nothing says more
    @Test
    void staff_directorStopsPersonWhoWorksElsewhere_looksStopped() {
        school.access(ORG_A, SECRETARY_A1, "ACCOUNTANT", ESTABLISHMENT_A2);

        JsonNode answer = Json.body(school.stop(DIRECTOR_A1, SECRETARY_A1.id()));

        assertThat(answer.get("accesses")).isEmpty();
        assertThat(accesses(answer.get("stopped"))).containsExactly("SECRETARY@" + ESTABLISHMENT_A1);
        assertThat(answer.toString()).doesNotContain(ESTABLISHMENT_A2.toString());
        assertThat(accesses(find(school.staff(OWNER_A), SECRETARY_A1)))
                .containsExactly("ACCOUNTANT@" + ESTABLISHMENT_A2);
    }

    // rights table: a director of all the schools sees every secretary and accountant, no owner nor director
    @Test
    void staff_directorOfAll_officeStaffOnly() {
        assertThat(names(school.staff(DIRECTOR_ALL))).containsExactly("Accountant A1", "Secretary A1");
        assertThat(school.staff(DIRECTOR_ALL).get("mayGiveAllSchools").asBoolean())
                .isTrue();
        assertThat(school.staff(DIRECTOR_A1).get("mayGiveAllSchools").asBoolean())
                .isFalse();
        assertThat(school.staff(DIRECTOR_A1).get("severalSchools").asBoolean()).isTrue();
    }

    // F-111 AC-3: teachers are in the list, for their school only
    @Test
    void staff_teacher_listedForTheirSchool() {
        TestUser teacher = StaffSchool.person("teacher.a2", "Teacher A2");
        school.create(teacher);
        school.access(ORG_A, teacher, "TEACHER", ESTABLISHMENT_A2);
        school.invited(OWNER_A, "t@example.tn", "TEACHER", ESTABLISHMENT_A2);

        assertThat(accesses(find(school.staff(OWNER_A), teacher))).containsExactly("TEACHER@" + ESTABLISHMENT_A2);
        assertThat(school.staff(OWNER_A).get("invitations")).hasSize(1);
        assertThat(find(school.staff(DIRECTOR_ALL), teacher)).isNotNull();
        assertThat(find(school.staff(DIRECTOR_A1), teacher)).isNull();
        assertThat(school.staff(DIRECTOR_A1).get("invitations")).isEmpty();
        assertProblem(school.member(DIRECTOR_A1, teacher.id()), HttpStatus.NOT_FOUND, "staff.memberNotFound");
    }

    // TEACHER_A has no school (data older than F-111): the access opens nothing and is not shown
    @Test
    void member_teacherWithoutSchoolParentOrUnknown_404() {
        for (UUID id : List.of(TEACHER_A.id(), PARENT_AB.id(), UUID.randomUUID())) {
            assertProblem(school.member(OWNER_A, id), HttpStatus.NOT_FOUND, "staff.memberNotFound");
        }
    }

    // AC-33: the list stays readable, every change is refused
    @Test
    void staff_suspendedOrganization_readOnly() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertThat(school.get(OWNER_A, StaffSchool.STAFF)).hasStatus(HttpStatus.OK);
        assertThat(school.member(OWNER_A, SECRETARY_A1.id())).hasStatus(HttpStatus.OK);
        for (Operation operation : (Iterable<Operation>) operations().filter(StaffListIT::isWrite)::iterator) {
            assertProblem(call(operation, OWNER_A, ORG_A), HttpStatus.FORBIDDEN, "organization.suspended");
        }
        assertThat(school.activeAccesses(SECRETARY_A1.id())).hasSize(1);
    }

    static Stream<Operation> operations() {
        return OpenApiOperations.all().stream()
                .filter(operation -> operation.path().startsWith("/api/v1/staff"));
    }

    @Test
    void operations_staff_ten() {
        assertThat(operations()).hasSize(10);
    }

    // AC-5: nobody but owners and directors, on every endpoint; the history is for owners
    @ParameterizedTest(name = "{0}")
    @MethodSource("operations")
    void staffOperation_otherRoles_403(Operation operation) {
        TestUser student = StaffSchool.person("student", "Student");
        school.create(student);
        school.access(ORG_A, student, "STUDENT", null);
        List<TestUser> refused = new ArrayList<>(List.of(SECRETARY_A1, ACCOUNTANT_A1, TEACHER_A, PARENT_AB, student));
        if (!operation.roles().contains("DIRECTOR")) {
            refused.add(DIRECTOR_A1);
            refused.add(DIRECTOR_ALL);
        }

        for (TestUser user : refused) {
            assertProblem(call(operation, user, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
        assertProblem(call(operation, OWNER_A, ORG_B), HttpStatus.FORBIDDEN, "tenant.forbidden");
    }

    // AC-34: the owner of B, on a person, an access and an invitation of A
    @ParameterizedTest(name = "{0}")
    @MethodSource("operations")
    void staffOperation_otherOrganization_nothingReadNorChanged(Operation operation) {
        UUID invitation = school.invited(OWNER_A, "a@example.tn", "SECRETARY", ESTABLISHMENT_A1);
        List<Map<String, Object>> before = state();

        MvcTestResult result = call(operation, OWNER_B, ORG_B, invitation);

        assertThat(bodyOf(result)).doesNotContain("a@example.tn", SECRETARY_A1.email(), ESTABLISHMENT_A1.toString());
        if (operation.operationId().equals("getStaff")) {
            assertThat(result).hasStatus(HttpStatus.OK);
            assertThat(names(Json.body(result))).containsExactly("Owner B", "Secretary B");
        } else {
            // the invitation of B names a school of A
            assertThat(result).hasStatus(HttpStatus.NOT_FOUND);
        }
        assertThat(state()).isEqualTo(before);
        assertThat(school.count("SELECT count(*) FROM staff_access_event WHERE tenant_id = ?", ORG_B))
                .isZero();
    }

    private List<Map<String, Object>> state() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id, status, version FROM membership UNION ALL SELECT id, status, version FROM invitation"
                        + " ORDER BY id")
                .query()
                .listOfRows());
    }

    private MvcTestResult call(Operation operation, TestUser user, UUID tenant) {
        return call(operation, user, tenant, UUID.randomUUID());
    }

    /** With a valid body, on the secretary of school A1. */
    private MvcTestResult call(Operation operation, TestUser user, UUID tenant, UUID invitation) {
        String path = operation
                .path()
                .replace("{userId}", SECRETARY_A1.id().toString())
                .replace("{accessId}", MEMBERSHIP_SECRETARY_A1.toString())
                .replace("{invitationId}", invitation.toString());
        Map<String, Object> body = isWrite(operation)
                ? Map.of(
                        "email",
                        "x@example.tn",
                        "language",
                        "fr",
                        "role",
                        "ACCOUNTANT",
                        "establishmentId",
                        ESTABLISHMENT_A1,
                        "version",
                        0)
                : null;
        return new ApiCalls(mvc, fixture)
                .send(HttpMethod.valueOf(operation.method().toUpperCase()), path, body, user, tenant);
    }

    private static boolean isWrite(Operation operation) {
        return !operation.method().equals("get");
    }

    private static String bodyOf(MvcTestResult result) {
        try {
            return result.getResponse().getContentAsString();
        } catch (java.io.UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static List<String> names(JsonNode staff) {
        return texts(staff.get("members"), "displayName");
    }

    private static List<String> texts(JsonNode array, String field) {
        List<String> found = new ArrayList<>();
        array.forEach(item -> found.add(item.get(field).asString()));
        return found;
    }
}
