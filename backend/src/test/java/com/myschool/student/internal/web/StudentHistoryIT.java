package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StudentCalls.family;
import static com.myschool.testsupport.StudentCalls.guardian;
import static com.myschool.testsupport.StudentCalls.guardians;
import static com.myschool.testsupport.StudentCalls.id;
import static com.myschool.testsupport.StudentCalls.student;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-102 AC-33, design 7.3: Historique of a student and a family. */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentHistoryIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private UUID studentId;
    private UUID familyId;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        JsonNode created = calls.registerSimple(
                "Testeur", "Enfant", StudentTestData.nextPhone(), ESTABLISHMENT_A1, SECRETARY_A1, ORG_A);
        studentId = id(created, "studentId");
        familyId = id(created, "familyId");
    }

    private static List<String> actions(JsonNode page) {
        List<String> actions = new ArrayList<>();
        page.get("content")
                .forEach(event -> actions.add(event.get("action").asString() + "/"
                        + event.get("outcome").asString()));
        return actions;
    }

    // OWNER: newest first, actor display name and current roles; denied shown, error hidden
    @Test
    void studentHistory_owner_newestFirst_deniedShownErrorHidden() {
        calls.api().get(student(studentId), SECRETARY_A1, ORG_A); // viewed
        // denied: SECRETARY tries to change the matricule (service-level 403)
        calls.api().patch(student(studentId), Map.of("version", 0, "matricule", "X-1"), SECRETARY_A1, ORG_A);
        // error: stale version
        calls.api().patch(student(studentId), Map.of("version", 99, "notes", "x"), SECRETARY_A1, ORG_A);

        JsonNode page = calls.get(student(studentId) + "/history-events", OWNER_A, ORG_A);

        assertThat(actions(page)).containsExactly("student.updated/denied", "student.viewed/ok", "student.created/ok");
        JsonNode actor = page.get("content").get(2).get("actor");
        assertThat(actor.get("displayName").asString()).isEqualTo("Secretary A1");
        assertThat(actor.get("former").asBoolean()).isFalse();
        assertThat(actor.get("roles")).extracting(JsonNode::asString).containsExactly("SECRETARY");
        assertThat(page.get("page").get("totalElements").asLong()).isEqualTo(3);
        assertThat(calls.get(student(studentId) + "/history-events?size=1&page=1", OWNER_A, ORG_A)
                        .get("content"))
                .hasSize(1);
    }

    // a staff member without membership in the tenant (or SYSTEM) -> former staff
    @Test
    void studentHistory_unknownActor_former() {
        fixture.asOwner(() -> fixture.owner()
                .sql("DELETE FROM membership WHERE id = ?")
                .param(TenantFixture.MEMBERSHIP_SECRETARY_A1)
                .update());

        JsonNode actor = calls.get(student(studentId) + "/history-events", OWNER_A, ORG_A)
                .get("content")
                .get(0)
                .get("actor");

        assertThat(actor.get("former").asBoolean()).isTrue();
        assertThat(actor.get("displayName").isNull()).isTrue();
    }

    // DIRECTOR of the student's establishment: ok; DIRECTOR elsewhere: 404; SECRETARY/ACCOUNTANT: 403; tenant B: 404
    @Test
    void studentHistory_access() {
        assertThat(calls.api().get(student(studentId) + "/history-events", DIRECTOR_A1, ORG_A))
                .hasStatus(HttpStatus.OK);
        assertProblem(
                calls.api().get(student(studentId) + "/history-events", SECRETARY_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertProblem(
                calls.api().get(student(studentId) + "/history-events", ACCOUNTANT_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertProblem(
                calls.api().get(student(studentId) + "/history-events", OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "student.notFound");

        UUID e2Student = new StudentTestData(fixture).student(ORG_A, familyId, ESTABLISHMENT_A2, "E2-1");
        assertProblem(
                calls.api().get(student(e2Student) + "/history-events", DIRECTOR_A1, ORG_A),
                HttpStatus.NOT_FOUND,
                "student.notFound");
    }

    // family history: family and guardian events (removed guardian included), not the children's events
    @Test
    void familyHistory_includesGuardianEventsExcludesChildren() {
        JsonNode added = Json.body(calls.api()
                .post(
                        guardians(familyId),
                        Map.of("lastNameFr", "Testeur", "firstNameFr", "Oncle", "relationship", "OTHER"),
                        OWNER_A,
                        ORG_A));
        calls.api()
                .delete(
                        guardian(familyId, id(added, "id")) + "?version="
                                + added.get("version").asLong(),
                        OWNER_A,
                        ORG_A);
        calls.api().get(family(familyId), DIRECTOR_A1, ORG_A);
        calls.api().get(student(studentId), DIRECTOR_A1, ORG_A);

        JsonNode page = calls.get(family(familyId) + "/history-events", DIRECTOR_A1, ORG_A);

        assertThat(actions(page))
                .containsExactly(
                        "family.viewed/ok",
                        "guardian.deleted/ok",
                        "guardian.created/ok",
                        "guardian.created/ok",
                        "family.created/ok");
        assertThat(page.get("content").get(1).get("targetType").asString()).isEqualTo("GUARDIAN");
    }
}
