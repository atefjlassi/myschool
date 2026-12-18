package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ApiCalls.classes;
import static com.myschool.testsupport.ApiCalls.level;
import static com.myschool.testsupport.ApiCalls.newClass;
import static com.myschool.testsupport.ApiCalls.offeredLevels;
import static com.myschool.testsupport.ApiCalls.selection;
import static com.myschool.testsupport.ApiCalls.yearBody;
import static com.myschool.testsupport.ApiCalls.years;
import static com.myschool.testsupport.CatalogIds.PRIMARY_1;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-101 AC-1, AC-10 / design 5, 9: setup wizard progress, step requirements, DONE audit. */
@TenantIsolationTest
@RequiredArgsConstructor
class SetupProgressIT {

    private static final String PROGRESS = "/api/v1/setup-progress";
    private static final String COMPLETE = PROGRESS + "/completed-steps";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;

    @BeforeEach
    void setUp() {
        fixture.reset();
        api = new ApiCalls(mvc, fixture);
    }

    // AC-1: a fresh organization starts at ORGANIZATION; ESTABLISHMENTS needs an establishment
    @Test
    void progress_freshOrganization_firstStepThenEstablishmentsRequired() {
        JsonNode progress = Json.body(api.get(PROGRESS, OWNER_B, ORG_B));
        assertThat(progress.get("completed").asBoolean()).isFalse();
        assertThat(progress.get("nextStep").get("step").asString()).isEqualTo("ORGANIZATION");
        assertThat(progress.get("organizationSteps"))
                .extracting(n -> n.get("step").asString())
                .containsExactly("ORGANIZATION", "ESTABLISHMENTS", "DONE");

        JsonNode afterOrg = Json.body(complete("ORGANIZATION", null, OWNER_B, ORG_B));
        assertThat(afterOrg.get("nextStep").get("step").asString()).isEqualTo("ESTABLISHMENTS");
        assertProblem(complete("ESTABLISHMENTS", null, OWNER_B, ORG_B), HttpStatus.CONFLICT, "setup.stepIncomplete");
    }

    // AC-1: order across 2 establishments (oldest first), idempotent completion, resume at the first gap
    @Test
    void progress_twoEstablishments_orderAndIdempotent() {
        fixture.withEstablishments();
        complete("ORGANIZATION", null, OWNER_A, ORG_A);
        JsonNode first = Json.body(complete("ESTABLISHMENTS", null, OWNER_A, ORG_A));
        assertThat(first.get("nextStep").toString())
                .isEqualTo("{\"step\":\"ACADEMIC_YEAR\",\"establishmentId\":\"" + ESTABLISHMENT_A1 + "\"}");
        String completedAt =
                first.get("organizationSteps").get(1).get("completedAt").asString();

        JsonNode again = Json.body(complete("ESTABLISHMENTS", null, OWNER_A, ORG_A));
        assertThat(again.get("organizationSteps").get(1).get("completedAt").asString())
                .isEqualTo(completedAt);
        assertThat(again.get("establishments"))
                .extracting(n -> n.get("establishmentId").asString())
                .containsExactly(ESTABLISHMENT_A1.toString(), ESTABLISHMENT_A2.toString());

        assertThat(complete("SERVICES", ESTABLISHMENT_A1, OWNER_A, ORG_A)).hasStatusOk();
        JsonNode resumed = Json.body(api.get(PROGRESS, OWNER_A, ORG_A));
        assertThat(resumed.get("nextStep").get("step").asString()).isEqualTo("ACADEMIC_YEAR");
        assertThat(resumed.get("establishments")
                        .get(0)
                        .get("steps")
                        .get(3)
                        .get("completedAt")
                        .isNull())
                .isFalse();
    }

    // AC-1: ACADEMIC_YEAR / LEVELS / CLASSES are checked by academic through the SPI (current year)
    @Test
    void complete_academicSteps_requirementsFromAcademicSpi() {
        fixture.withEstablishments();
        assertProblem(
                complete("ACADEMIC_YEAR", ESTABLISHMENT_A1, OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "setup.stepIncomplete");

        int first = LocalDate.now().getMonthValue() >= 9
                ? LocalDate.now().getYear()
                : LocalDate.now().getYear() - 1;
        String label = first + "-" + (first + 1);
        UUID yearId = UUID.fromString(api.postJson(years(ESTABLISHMENT_A1), yearBody(label), DIRECTOR_A1, ORG_A)
                .get("id")
                .asString());
        assertThat(complete("ACADEMIC_YEAR", ESTABLISHMENT_A1, DIRECTOR_A1, ORG_A))
                .hasStatusOk();

        assertProblem(
                complete("LEVELS", ESTABLISHMENT_A1, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "setup.stepIncomplete");
        String levelId = Json.body(
                        api.put(offeredLevels(ESTABLISHMENT_A1, yearId), selection(level(PRIMARY_1)), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();
        assertThat(complete("LEVELS", ESTABLISHMENT_A1, DIRECTOR_A1, ORG_A)).hasStatusOk();

        assertProblem(
                complete("CLASSES", ESTABLISHMENT_A1, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "setup.stepIncomplete");
        api.post(
                classes(ESTABLISHMENT_A1, yearId),
                Map.of("classes", List.of(newClass(levelId, "1B1"))),
                OWNER_A,
                ORG_A);
        assertThat(complete("CLASSES", ESTABLISHMENT_A1, DIRECTOR_A1, ORG_A)).hasStatusOk();
        assertThat(complete("SERVICES", ESTABLISHMENT_A1, DIRECTOR_A1, ORG_A)).hasStatusOk();
    }

    // AC-1: DONE with a missing step -> 409 setup.incomplete (audited error); when complete -> audited ok
    @Test
    void complete_done_requiresEverythingAndIsAudited() {
        fixture.withEstablishments();
        complete("ORGANIZATION", null, OWNER_A, ORG_A);
        complete("ESTABLISHMENTS", null, OWNER_A, ORG_A);
        insertEstablishmentSteps(ESTABLISHMENT_A1);

        assertProblem(complete("DONE", null, OWNER_A, ORG_A), HttpStatus.CONFLICT, "setup.incomplete");

        insertEstablishmentSteps(ESTABLISHMENT_A2);
        JsonNode done = Json.body(complete("DONE", null, OWNER_A, ORG_A));
        assertThat(done.get("completed").asBoolean()).isTrue();
        assertThat(done.get("nextStep").isNull()).isTrue();
        assertThat(fixture.auditRows("setup.completed"))
                .extracting(row -> row.get("outcome") + ":" + row.get("error_code"))
                .containsExactly("error:setup.incomplete", "ok:null");
        assertThat(fixture.auditRows("setup.completed").getLast())
                .containsEntry("tenant_id", ORG_A)
                .containsEntry("target_type", "ORGANIZATION")
                .containsEntry("actor_user_id", OWNER_A.id());
    }

    // Review fix: DONE completed concurrently -> 200 idempotent, and no false "error" audit row
    @Test
    void complete_doneRace_idempotentWithoutErrorAudit() throws Exception {
        fixture.withEstablishments();
        complete("ORGANIZATION", null, OWNER_A, ORG_A);
        complete("ESTABLISHMENTS", null, OWNER_A, ORG_A);
        insertEstablishmentSteps(ESTABLISHMENT_A1);
        insertEstablishmentSteps(ESTABLISHMENT_A2);

        CompletableFuture<MvcTestResult> done = fixture.asOwner(() -> {
            fixture.owner()
                    .sql("INSERT INTO setup_progress (tenant_id, step, completed_at) VALUES (?, 'DONE', now())")
                    .param(ORG_A)
                    .update();
            // the request passes its checks, then blocks on the unique key until this transaction commits
            CompletableFuture<MvcTestResult> call =
                    CompletableFuture.supplyAsync(() -> complete("DONE", null, OWNER_A, ORG_A));
            sleep(1500);
            return call;
        });

        MvcTestResult result = done.get(30, TimeUnit.SECONDS);
        assertThat(result).hasStatusOk();
        assertThat(Json.body(result).get("completed").asBoolean()).isTrue();
        assertThat(fixture.auditRows("setup.completed"))
                .extracting(row -> row.get("outcome"))
                .doesNotContain("error");
    }

    private static void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // AC-10: a DIRECTOR sees only E1's steps, no organization steps, and cannot complete org steps / DONE
    @Test
    void progress_director_scopedAndOrgStepsForbidden() {
        fixture.withEstablishments();

        JsonNode progress = Json.body(api.get(PROGRESS, DIRECTOR_A1, ORG_A));
        assertThat(progress.get("organizationSteps")).isEmpty();
        assertThat(progress.get("establishments"))
                .extracting(n -> n.get("establishmentId").asString())
                .containsExactly(ESTABLISHMENT_A1.toString());
        assertThat(progress.get("nextStep").get("establishmentId").asString()).isEqualTo(ESTABLISHMENT_A1.toString());

        assertProblem(complete("ORGANIZATION", null, DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(complete("DONE", null, DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                complete("SERVICES", ESTABLISHMENT_A2, DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(complete("SERVICES", ESTABLISHMENT_A1, DIRECTOR_A1, ORG_A)).hasStatusOk();
        assertProblem(api.get(PROGRESS, TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // Design 5: the establishmentId presence must match the step; unknown establishment -> 404
    @Test
    void complete_wrongShape_400Or404() {
        fixture.withEstablishments();

        assertProblem(
                complete("ORGANIZATION", ESTABLISHMENT_A1, OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
        assertProblem(complete("LEVELS", null, OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
        assertProblem(
                complete("SERVICES", TenantFixture.ESTABLISHMENT_B1, OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
    }

    private MvcTestResult complete(String step, UUID establishmentId, TenantFixture.TestUser user, UUID tenant) {
        Map<String, Object> body = new HashMap<>();
        body.put("step", step);
        if (establishmentId != null) {
            body.put("establishmentId", establishmentId.toString());
        }
        return api.post(COMPLETE, body, user, tenant);
    }

    private void insertEstablishmentSteps(UUID establishmentId) {
        fixture.asOwner(() -> {
            for (String step : List.of("ACADEMIC_YEAR", "LEVELS", "CLASSES", "SERVICES")) {
                fixture.owner()
                        .sql("INSERT INTO setup_progress (tenant_id, establishment_id, step, completed_at)"
                                + " VALUES (?, ?, ?, now())")
                        .params(ORG_A, establishmentId, step)
                        .update();
            }
            return null;
        });
    }
}
