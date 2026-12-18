package com.myschool.academic.internal.web;

import static com.myschool.testsupport.ApiCalls.offeredLevels;
import static com.myschool.testsupport.ApiCalls.selection;
import static com.myschool.testsupport.ApiCalls.term;
import static com.myschool.testsupport.ApiCalls.year;
import static com.myschool.testsupport.ApiCalls.yearBody;
import static com.myschool.testsupport.ApiCalls.years;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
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

/** F-101 AC-3, AC-4, AC-9, AC-10, AC-12 / design 6.2: academic years and terms. */
@TenantIsolationTest
@RequiredArgsConstructor
class AcademicYearControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
    }

    // AC-4: year with 3 terms created; terms ordered; version 0
    @Test
    void create_valid_201WithTerms() {
        MvcTestResult result = api.post(years(ESTABLISHMENT_A1), yearBody("2026-2027"), DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        assertThat(body.get("label").asString()).isEqualTo("2026-2027");
        assertThat(body.get("establishmentId").asString()).isEqualTo(ESTABLISHMENT_A1.toString());
        assertThat(body.get("terms")).extracting(t -> t.get("ordinal").asInt()).containsExactly(1, 2, 3);
        assertThat(body.get("terms").get(1).get("startDate").asString()).isEqualTo("2027-01-04");
        assertThat(Json.body(api.get(years(ESTABLISHMENT_A1), OWNER_A, ORG_A)).get("content"))
                .hasSize(1);
    }

    // AC-4: violations are field-level errors, nothing written
    @Test
    void create_overlappingTerms_400FieldPath() {
        Map<String, Object> body = yearBody("2026-2027");
        body.put(
                "terms",
                List.of(
                        term(1, "2026-09-15", "2026-12-19"),
                        term(2, "2026-12-19", "2027-03-13"),
                        term(3, "2027-03-29", "2027-07-15")));

        MvcTestResult result = api.post(years(ESTABLISHMENT_A1), body, OWNER_A, ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        String errors = Json.body(result).get("errors").toString();
        assertThat(errors)
                .contains("{\"field\":\"terms[1].startDate\",\"code\":\"term.overlap\"}")
                .contains("{\"field\":\"terms[2].endDate\",\"code\":\"term.outsideYear\"}");
        assertThat(Json.body(api.get(years(ESTABLISHMENT_A1), OWNER_A, ORG_A)).get("content"))
                .isEmpty();
    }

    // AC-4: bad label and two terms
    @Test
    void create_badLabelAndTwoTerms_400() {
        Map<String, Object> body = yearBody("2026-2027");
        body.put("label", "2026-2028");
        body.put("terms", List.of(term(1, "2026-09-15", "2026-12-19"), term(2, "2027-01-04", "2027-03-13")));

        MvcTestResult result = api.post(years(ESTABLISHMENT_A1), body, OWNER_A, ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains("academicYear.labelFormat")
                .contains("term.count");
    }

    // Design 6.2: duplicate label / overlapping year in the establishment -> 409; another establishment is fine
    @Test
    void create_duplicateOrOverlap_409() {
        api.post(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A);

        assertProblem(
                api.post(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.duplicateLabel");
        Map<String, Object> overlapping = yearBody("2027-2028");
        overlapping.put("startDate", "2027-06-01");
        overlapping.put(
                "terms",
                List.of(
                        term(1, "2027-06-01", "2027-12-19"),
                        term(2, "2028-01-04", "2028-03-13"),
                        term(3, "2028-03-29", "2028-06-30")));
        assertProblem(
                api.post(years(ESTABLISHMENT_A1), overlapping, OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.overlap");
        assertThat(api.post(years(ESTABLISHMENT_A2), yearBody("2026-2027"), OWNER_A, ORG_A))
                .hasStatus(HttpStatus.CREATED);
    }

    // Review fix: overlapping years created concurrently are serialised by the establishment row lock:
    // one 201, one 409 academicYear.overlap (without the lock both checks would pass)
    @Test
    void create_concurrentOverlappingYears_oneOverlapConflict() throws Exception {
        Map<String, Object> second = yearBody("2027-2028");
        second.put("startDate", "2027-06-01");
        second.put(
                "terms",
                List.of(
                        term(1, "2027-06-01", "2027-12-19"),
                        term(2, "2028-01-04", "2028-03-13"),
                        term(3, "2028-03-29", "2028-06-30")));

        List<CompletableFuture<MvcTestResult>> calls = fixture.asOwner(() -> {
            // hold the establishment row so both requests are in flight before either can proceed
            fixture.owner()
                    .sql("SELECT id FROM establishment WHERE id = ? FOR UPDATE")
                    .param(ESTABLISHMENT_A1)
                    .query()
                    .listOfRows();
            List<CompletableFuture<MvcTestResult>> started = List.of(
                    CompletableFuture.supplyAsync(
                            () -> api.post(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A)),
                    CompletableFuture.supplyAsync(() -> api.post(years(ESTABLISHMENT_A1), second, OWNER_A, ORG_A)));
            try {
                Thread.sleep(1500);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return started;
        });

        List<Integer> statuses = new ArrayList<>();
        for (CompletableFuture<MvcTestResult> call : calls) {
            MvcTestResult result = call.get(30, TimeUnit.SECONDS);
            statuses.add(result.getResponse().getStatus());
            if (result.getResponse().getStatus() == 409) {
                assertThat(Json.body(result).get("code").asString()).isEqualTo("academicYear.overlap");
            }
        }
        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(Json.body(api.get(years(ESTABLISHMENT_A1), OWNER_A, ORG_A)).get("content"))
                .hasSize(1);
    }

    // AC-3 / AC-9: replace the whole aggregate (copied dates edited); version required and checked
    @Test
    void replace_valid_termsMatchedByOrdinalVersionBumped() {
        JsonNode created = api.postJson(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A);
        String uri = year(ESTABLISHMENT_A1, UUID.fromString(created.get("id").asString()));
        String term2Id = created.get("terms").get(1).get("id").asString();

        Map<String, Object> body = yearBody("2026-2027");
        body.put("endDate", "2027-06-25");
        body.put(
                "terms",
                List.of(
                        term(1, "2026-09-15", "2026-12-19"),
                        term(2, "2027-01-05", "2027-03-13"),
                        term(3, "2027-03-29", "2027-06-25")));

        assertProblem(api.put(uri, body, OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
        body.put("version", 0);
        MvcTestResult result = api.put(uri, body, DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatusOk();
        JsonNode replaced = Json.body(result);
        assertThat(replaced.get("endDate").asString()).isEqualTo("2027-06-25");
        assertThat(replaced.get("terms").get(1).get("id").asString()).isEqualTo(term2Id);
        assertThat(replaced.get("terms").get(1).get("startDate").asString()).isEqualTo("2027-01-05");
        assertThat(replaced.get("version").asLong()).isEqualTo(1);
        assertProblem(api.put(uri, body, OWNER_A, ORG_A), HttpStatus.CONFLICT, "resource.conflict");
    }

    // Design 6.2: delete with offered levels -> 409 academicYear.inUse; then clean delete -> 204
    @Test
    void delete_withOfferedLevels_409ThenClean204() {
        JsonNode created = api.postJson(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A);
        UUID yearId = UUID.fromString(created.get("id").asString());
        api.put(
                offeredLevels(ESTABLISHMENT_A1, yearId),
                selection(ApiCalls.level(CatalogIds.PRIMARY_1)),
                OWNER_A,
                ORG_A);

        assertProblem(
                api.delete(year(ESTABLISHMENT_A1, yearId) + "?version=0", OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.inUse");

        api.put(offeredLevels(ESTABLISHMENT_A1, yearId), selection(), OWNER_A, ORG_A);
        assertThat(api.delete(year(ESTABLISHMENT_A1, yearId) + "?version=0", OWNER_A, ORG_A))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM term WHERE academic_year_id = ?")
                        .param(yearId)
                        .query(Long.class)
                        .single()))
                .isZero();
    }

    // AC-3 / AC-10: DIRECTOR of A1 reading A2's year (copy from) -> 403; OWNER may
    @Test
    void get_directorOnOtherEstablishment_403() {
        JsonNode created = api.postJson(years(ESTABLISHMENT_A2), yearBody("2026-2027"), OWNER_A, ORG_A);
        String uri = year(ESTABLISHMENT_A2, UUID.fromString(created.get("id").asString()));

        assertProblem(api.get(uri, DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(api.get(years(ESTABLISHMENT_A2), DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(api.get(uri, OWNER_A, ORG_A)).hasStatusOk();
        assertProblem(api.get(years(ESTABLISHMENT_A1), TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // ADR-0014: a year is only reachable through its own establishment's path
    @Test
    void get_yearThroughOtherEstablishmentPath_404() {
        JsonNode created = api.postJson(years(ESTABLISHMENT_A2), yearBody("2026-2027"), OWNER_A, ORG_A);

        assertProblem(
                api.get(year(ESTABLISHMENT_A1, UUID.fromString(created.get("id").asString())), DIRECTOR_A1, ORG_A),
                HttpStatus.NOT_FOUND,
                "academicYear.notFound");
    }

    // AC-12: tenant B cannot see or use A's establishment or year
    @Test
    void isolation_ownerB_404() {
        JsonNode created = api.postJson(years(ESTABLISHMENT_A1), yearBody("2026-2027"), OWNER_A, ORG_A);
        UUID yearId = UUID.fromString(created.get("id").asString());

        assertProblem(api.get(years(ESTABLISHMENT_A1), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(
                api.get(year(ESTABLISHMENT_A1, yearId), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertProblem(
                api.get(year(ESTABLISHMENT_B1, yearId), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "academicYear.notFound");
        assertProblem(
                api.post(years(ESTABLISHMENT_A1), yearBody("2027-2028"), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
    }
}
