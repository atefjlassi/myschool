package com.myschool.finance.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeePriceRepository;
import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;
import java.util.stream.StreamSupport;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-104 part A: fee plan as a draft, prices, rules, copy, changes of an active plan, access and isolation. */
@TenantIsolationTest
@RequiredArgsConstructor
class FeePlanIT {

    private static final YearMonth FIRST = YearMonth.from(EnrollmentTestData.YEAR_START);
    private static final YearMonth NEXT =
            YearMonth.from(EnrollmentTestData.TODAY).plusMonths(1);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final FeePlanRepository planRepository;
    private final FeePriceRepository priceRepository;

    private ApiCalls api;
    private EnrollmentTestData data;
    private UUID year;
    private UUID level1;
    private UUID level2;
    private UUID canteen;
    private String uri;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
        data = new EnrollmentTestData(fixture);
        year = data.runningYear(ORG_A, ESTABLISHMENT_A1);
        level1 = data.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_1, "1B");
        level2 = data.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_2, "2B");
        canteen = service(ORG_A, ESTABLISHMENT_A1, "Cantine");
        uri = plan(ESTABLISHMENT_A1, year);
    }

    // AC-1, AC-3, AC-4, AC-24: a draft with the usual fees, every month, discounts on tuition only
    @Test
    void create_empty_draftWithUsualFees() {
        assertProblem(api.get(uri, OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "feePlan.notFound");

        MvcTestResult result = api.post(uri, Map.of(), DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode plan = Json.body(result).get("plan");
        assertThat(plan.get("status").asString()).isEqualTo("DRAFT");
        assertThat(plan.get("billingStartMonth").asString()).isEqualTo(FIRST.toString());
        assertThat(texts(plan.get("fees"), "kind")).containsExactly("REGISTRATION", "TUITION", "SERVICE");
        JsonNode tuition = fee(plan, "TUITION");
        assertThat(tuition.get("prices")).isEmpty();
        assertThat(tuition.get("periods").get(0).get("startDate").asString())
                .isEqualTo(EnrollmentTestData.YEAR_START.toString());
        assertThat(plan.get("discountRules").get("siblingFeeIds").toString()).isEqualTo("[" + tuition.get("id") + "]");
        assertThat(fixture.auditRows("feePlan.created"))
                .singleElement()
                .satisfies(row -> assertThat(row.get("target_id"))
                        .hasToString(plan.get("id").asString()));
        assertProblem(api.post(uri, Map.of(), OWNER_A, ORG_A), HttpStatus.CONFLICT, "feePlan.alreadyExists");
    }

    // AC-2: a price per level, 0 = free, absent = not for this level; money keeps 3 decimals
    @Test
    void replaceFee_draft_pricesPerLevel() {
        JsonNode plan = created();

        JsonNode after = ok(replace(plan, "TUITION", months(FIRST, 3), prices("280.500", "0.000"), null));

        JsonNode tuition = fee(after, "TUITION");
        assertThat(texts(tuition.get("prices"), "amount")).containsExactlyInAnyOrder("280.500", "0.000");
        assertThat(texts(tuition.get("periods"), "key"))
                .containsExactly(
                        FIRST.toString(),
                        FIRST.plusMonths(1).toString(),
                        FIRST.plusMonths(2).toString());
        assertThat(after.get("version").asLong()).isEqualTo(plan.get("version").asLong() + 1);

        JsonNode fewer = ok(replace(after, "TUITION", months(FIRST, 1), List.of(price(level2, "300.000")), null));
        assertThat(texts(fee(fewer, "TUITION").get("prices"), "amount")).containsExactly("300.000");
        assertThat(fee(fewer, "TUITION").get("periods")).hasSize(1);
    }

    // AC-1..AC-3: every wrong field has its code; nothing is saved
    @Test
    void addFee_invalid_400WithFieldCodes() {
        JsonNode plan = created();
        UUID foreignLevel = data.level(
                ORG_B, ESTABLISHMENT_B1, data.runningYear(ORG_B, ESTABLISHMENT_B1), CatalogIds.PRIMARY_1, "1B");
        Map<String, Object> fee = feeBody(
                "SERVICE",
                "Club",
                "MONTH",
                months(FIRST.minusMonths(1), 1),
                List.of(price(foreignLevel, "10.000"), price(level1, "10.000"), price(level1, "11.000")));

        MvcTestResult result = api.post(uri + "/fees", body(plan, "fee", fee), OWNER_A, ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .contains(
                        "{\"field\":\"fee.schoolServiceId\",\"code\":\"fee.serviceRequired\"}",
                        "{\"field\":\"fee.periods[0]\",\"code\":\"fee.periodInvalid\"}",
                        "{\"field\":\"fee.prices[0].offeredLevelId\",\"code\":\"validation.invalid\"}",
                        "{\"field\":\"fee.prices[2].offeredLevelId\",\"code\":\"validation.invalid\"}");
        for (String amount : List.of("-1.000", "10", "10.5", "abc")) {
            assertProblem(
                    api.post(
                            uri + "/fees",
                            body(plan, "fee", feeBody("OTHER", "X", "ONCE", once(), List.of(price(level1, amount)))),
                            OWNER_A,
                            ORG_A),
                    HttpStatus.BAD_REQUEST,
                    "request.invalid");
        }
        assertThat(get().get("version")).isEqualTo(plan.get("version"));
        assertThat(get().get("fees")).hasSize(3);
    }

    // AC-1, AC-11: add, one fee per service, delete; stale version
    @Test
    void addAndDeleteFee_draft() {
        JsonNode plan = created();
        Map<String, Object> second = feeBody("SERVICE", "Cantine 2", "MONTH", months(FIRST, 1), List.of());
        second.put("schoolServiceId", canteen);
        assertProblem(
                api.post(uri + "/fees", body(plan, "fee", second), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "fee.duplicateService");

        Map<String, Object> exam = body(
                plan, "fee", feeBody("OTHER", " Frais d'examen ", "ONCE", once(), List.of(price(level2, "40.000"))));
        MvcTestResult added = api.post(uri + "/fees", exam, OWNER_A, ORG_A);
        assertThat(added).hasStatus(HttpStatus.CREATED);
        JsonNode after = Json.body(added);
        JsonNode other = fee(after, "OTHER");
        assertThat(other.get("nameFr").asString()).isEqualTo("Frais d'examen");
        assertThat(other.get("deletable").asBoolean()).isTrue();
        assertProblem(api.post(uri + "/fees", exam, OWNER_A, ORG_A), HttpStatus.CONFLICT, "resource.conflict");

        String item = uri + "/fees/" + other.get("id").asString();
        assertThat(api.delete(item + "?version=" + after.get("version"), OWNER_A, ORG_A))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(get().get("fees")).hasSize(3);
        assertProblem(
                api.delete(item + "?version=" + get().get("version"), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "fee.notFound");
    }

    // AC-3, AC-5: billing start inside the year; the due day moves the months
    @Test
    void update_startAndDueDay_draft() {
        JsonNode plan = created();

        JsonNode after = ok(api.patch(
                uri,
                Map.of("version", plan.get("version").asLong(), "billingStartMonth", NEXT.toString(), "dueDay", 12),
                OWNER_A,
                ORG_A));

        assertThat(after.get("billingStartMonth").asString()).isEqualTo(NEXT.toString());
        assertThat(fee(after, "TUITION").get("periods").get(1).get("dueDate").asString())
                .isEqualTo(FIRST.plusMonths(1).atDay(12).toString());
        for (Object month : List.of(FIRST.minusMonths(1).toString(), "2026-13")) {
            assertProblem(
                    api.patch(
                            uri,
                            Map.of("version", after.get("version").asLong(), "billingStartMonth", month),
                            OWNER_A,
                            ORG_A),
                    HttpStatus.BAD_REQUEST,
                    "request.invalid");
        }
        assertProblem(
                api.patch(uri, Map.of("version", after.get("version").asLong(), "dueDay", 29), OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        Map<String, Object> cleared =
                new HashMap<>(Map.of("version", after.get("version").asLong()));
        cleared.put("dueDay", null);
        assertProblem(api.patch(uri, cleared, OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    // AC-24, AC-27: a rate or an amount per rank, the fees concerned
    @Test
    void replaceRules_draft_savedAndChecked() {
        JsonNode plan = created();
        String tuition = fee(plan, "TUITION").get("id").asString();

        JsonNode after = ok(rules(
                plan,
                List.of(Map.of("childRank", 2, "rate", "10"), Map.of("childRank", 3, "amount", "50.000")),
                Map.of("rate", "12.5"),
                List.of(tuition),
                null));

        JsonNode saved = after.get("discountRules");
        assertThat(saved.get("sibling")).hasSize(2);
        assertThat(saved.get("sibling").get(0).get("rate").asString()).isEqualTo("10");
        assertThat(saved.get("sibling").get(1).get("amount").asString()).isEqualTo("50.000");
        assertThat(saved.get("staff").get("rate").asString()).isEqualTo("12.5");
        assertThat(saved.get("staffFeeIds")).isEmpty();

        MvcTestResult wrong = rules(
                after,
                List.of(Map.of("childRank", 2, "rate", "10", "amount", "5.000"), Map.of("childRank", 2, "rate", "10")),
                null,
                List.of(UUID.randomUUID().toString()),
                null);
        assertProblem(wrong, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(wrong).get("errors").toString())
                .contains("discount.rateOrAmount", "rules.sibling[1].childRank", "rules.siblingFeeIds[0]");
        assertProblem(
                rules(after, List.of(Map.of("childRank", 2, "rate", "101")), null, List.of(), null),
                HttpStatus.BAD_REQUEST,
                "request.invalid");

        JsonNode none = ok(rules(after, List.of(), null, List.of(), null));
        assertThat(none.get("discountRules").get("sibling")).isEmpty();
        assertThat(none.get("discountRules").get("staff").isNull()).isTrue();
    }

    // AC-10: active plan: a new price is a new row from its month; the shape and the past do not change
    @Test
    void replaceFee_active_priceFromAMonth() {
        JsonNode draft = ok(replace(created(), "TUITION", months(FIRST, 6), prices("280.000", "300.000"), null));
        JsonNode plan = activate();
        assertThat(plan.get("fees")).hasSameSizeAs(draft.get("fees"));

        assertProblem(
                replace(plan, "TUITION", months(FIRST, 6), prices("290.000", "300.000"), null),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        assertProblem(
                replace(plan, "TUITION", months(FIRST, 5), prices("280.000", "300.000"), null),
                HttpStatus.CONFLICT,
                "feePlan.active");
        assertProblem(
                replace(plan, "TUITION", months(FIRST, 6), List.of(price(level1, "280.000")), NEXT),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        assertProblem(
                api.patch(
                        uri,
                        Map.of("version", plan.get("version").asLong(), "billingStartMonth", NEXT.toString()),
                        OWNER_A,
                        ORG_A),
                HttpStatus.CONFLICT,
                "feePlan.active");

        JsonNode after = ok(replace(plan, "TUITION", months(FIRST, 6), prices("290.000", "300.000"), NEXT));
        List<JsonNode> history = elements(fee(after, "TUITION").get("prices")).stream()
                .filter(p -> p.get("offeredLevelId").asString().equals(level1.toString()))
                .toList();
        assertThat(history)
                .extracting(
                        p -> p.get("amount").asString(), p -> p.get("current").asBoolean())
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("280.000", true),
                        org.assertj.core.groups.Tuple.tuple("290.000", false));

        // a second change from the same month replaces the first one
        JsonNode again = ok(replace(after, "TUITION", months(FIRST, 6), prices("295.000", "300.000"), NEXT));
        assertThat(texts(fee(again, "TUITION").get("prices"), "amount"))
                .containsExactlyInAnyOrder("280.000", "295.000", "300.000");
    }

    // AC-10: active plan: rules from a month; today's rules stay until then, and "none" can start later
    @Test
    void replaceRules_active_fromAMonth() {
        JsonNode draft = ok(
                rules(created(), List.of(Map.of("childRank", 2, "rate", "10")), Map.of("rate", "20"), List.of(), null));
        assertThat(draft.get("discountRules").get("upcoming")).isEmpty();
        JsonNode plan = activate();

        assertProblem(rules(plan, List.of(), null, List.of(), null), HttpStatus.BAD_REQUEST, "request.invalid");
        JsonNode after = ok(rules(plan, List.of(), Map.of("rate", "25"), List.of(), NEXT));

        JsonNode saved = after.get("discountRules");
        assertThat(saved.get("sibling").get(0).get("rate").asString()).isEqualTo("10");
        assertThat(saved.get("staff").get("rate").asString()).isEqualTo("20");
        assertThat(saved.get("upcoming")).hasSize(1);
        assertThat(saved.get("upcoming").get(0).get("sibling")).isEmpty();
        assertThat(saved.get("upcoming").get(0).get("staff").get("rate").asString())
                .isEqualTo("25");
    }

    // AC-8: levels by catalog, services by type and name; the rest is listed; the copy is a draft
    @Test
    void create_copy_matchesAndListsTheRest() {
        service(ORG_A, ESTABLISHMENT_A1, "Club");
        JsonNode source = ok(replace(created(), "TUITION", months(FIRST, 4), prices("280.000", "300.000"), null));
        ok(rules(source, List.of(Map.of("childRank", 2, "rate", "10")), null, List.of(), null));
        activate();
        UUID target = data.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID targetLevel = data.level(ORG_A, ESTABLISHMENT_A2, target, CatalogIds.PRIMARY_1, "1B");
        UUID targetCanteen = service(ORG_A, ESTABLISHMENT_A2, "CANTINE");
        Map<String, Object> copy =
                Map.of("copyFrom", Map.of("establishmentId", ESTABLISHMENT_A1, "academicYearId", year));

        MvcTestResult result = api.post(plan(ESTABLISHMENT_A2, target), copy, OWNER_A, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        assertThat(elements(body.get("notCopied")))
                .extracting(JsonNode::asString)
                .containsExactlyInAnyOrder("Niveau 2B", "Club");
        JsonNode plan = body.get("plan");
        assertThat(plan.get("status").asString()).isEqualTo("DRAFT");
        JsonNode tuition = fee(plan, "TUITION");
        assertThat(tuition.get("periods")).hasSize(4);
        assertThat(texts(tuition.get("prices"), "offeredLevelId")).containsExactly(targetLevel.toString());
        assertThat(texts(tuition.get("prices"), "amount")).containsExactly("280.000");
        assertThat(texts(plan.get("fees"), "schoolServiceId")).contains(targetCanteen.toString());
        assertThat(plan.get("discountRules").get("sibling").get(0).get("rate").asString())
                .isEqualTo("10");
        assertThat(plan.get("discountRules").get("siblingFeeIds")).isEmpty();
    }

    // AC-8, AC-41, AC-43: only a plan the caller manages can be copied
    @Test
    void create_copyOutOfReach_403Or404() {
        UUID other = data.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID foreign = data.runningYear(ORG_B, ESTABLISHMENT_B1);
        assertThat(api.post(plan(ESTABLISHMENT_A2, other), Map.of(), OWNER_A, ORG_A))
                .hasStatus(HttpStatus.CREATED);
        assertThat(api.post(plan(ESTABLISHMENT_B1, foreign), Map.of(), OWNER_B, ORG_B))
                .hasStatus(HttpStatus.CREATED);

        assertProblem(
                api.post(
                        uri,
                        Map.of("copyFrom", Map.of("establishmentId", ESTABLISHMENT_A2, "academicYearId", other)),
                        DIRECTOR_A1,
                        ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertProblem(
                api.post(
                        uri,
                        Map.of("copyFrom", Map.of("establishmentId", ESTABLISHMENT_B1, "academicYearId", foreign)),
                        OWNER_A,
                        ORG_A),
                HttpStatus.NOT_FOUND,
                "feePlan.notFound");
        assertProblem(api.get(uri, OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "feePlan.notFound");
    }

    // AC-9: a year that has ended is read-only
    @Test
    void closedYear_readOnly() {
        UUID past = data.pastYear(ORG_A, ESTABLISHMENT_A1);
        assertProblem(
                api.post(plan(ESTABLISHMENT_A1, past), Map.of(), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.closed");
        JsonNode plan = created();
        data.update("UPDATE academic_year SET end_date = ? WHERE id = ?", EnrollmentTestData.TODAY.minusDays(1), year);

        assertProblem(
                api.patch(uri, Map.of("version", plan.get("version").asLong(), "dueDay", 6), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "academicYear.closed");
        assertThat(get().get("closed").asBoolean()).isTrue();
        assertThat(get().get("canEdit").asBoolean()).isFalse();
    }

    // AC-23: a priced service stays; an unpriced fee goes with its service
    @Test
    void deleteService_withOrWithoutPrice() {
        JsonNode plan = created();
        String service = ApiCalls.services(ESTABLISHMENT_A1) + "/" + canteen + "?version=0";
        ok(replace(plan, "SERVICE", months(FIRST, 2), List.of(price(level1, "90.000")), null));
        assertProblem(api.delete(service, OWNER_A, ORG_A), HttpStatus.CONFLICT, "service.inUse");
        assertThat(get().get("fees")).hasSize(3);

        ok(replace(get(), "SERVICE", months(FIRST, 2), List.of(), null));
        assertThat(api.delete(service, OWNER_A, ORG_A)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(texts(get().get("fees"), "kind")).containsExactly("REGISTRATION", "TUITION");
    }

    // AC-41: SECRETARY and ACCOUNTANT read the plan and the services; they change nothing
    @Test
    void roles_readersCannotChange() {
        JsonNode plan = created();
        for (TestUser reader : List.of(SECRETARY_A1, ACCOUNTANT_A1)) {
            JsonNode seen = ok(api.get(uri, reader, ORG_A));
            assertThat(seen.get("canEdit").asBoolean()).isFalse();
            assertThat(api.get(ApiCalls.services(ESTABLISHMENT_A1), reader, ORG_A))
                    .hasStatus(HttpStatus.OK);
            assertProblem(
                    api.patch(uri, Map.of("version", plan.get("version").asLong(), "dueDay", 6), reader, ORG_A),
                    HttpStatus.FORBIDDEN,
                    "auth.forbidden");
        }
        assertProblem(api.get(uri, TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // AC-43: another organization sees and changes nothing, by path or by a fee id
    @Test
    void isolation_otherOrganization() {
        JsonNode plan = ok(replace(created(), "TUITION", months(FIRST, 1), prices("280.000", "300.000"), null));
        UUID yearB = data.runningYear(ORG_B, ESTABLISHMENT_B1);
        JsonNode planB = Json.body(api.post(plan(ESTABLISHMENT_B1, yearB), Map.of(), OWNER_B, ORG_B))
                .get("plan");

        assertProblem(api.get(uri, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(
                api.get(plan(ESTABLISHMENT_B1, year), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "academicYear.notFound");
        assertProblem(
                api.delete(
                        plan(ESTABLISHMENT_B1, yearB) + "/fees/"
                                + fee(plan, "TUITION").get("id").asString() + "?version=" + planB.get("version"),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "fee.notFound");
        long plansB = fixture.asTenant(ORG_B, OWNER_B, planRepository::count);
        assertThat(plansB).isEqualTo(1);
        long pricesB = fixture.asTenant(ORG_B, OWNER_B, priceRepository::count);
        assertThat(pricesB).isEqualTo(0);
        long pricesA = fixture.asTenant(ORG_A, OWNER_A, priceRepository::count);
        assertThat(pricesA).isEqualTo(2);
    }

    // Two people save with the same version, or create at the same time: one wins, nothing is lost
    @Test
    void concurrency_sameVersion_oneWins() {
        List<Integer> creations = together(() -> api.post(uri, Map.of(), OWNER_A, ORG_A));
        assertThat(creations).containsExactlyInAnyOrder(201, 409);

        JsonNode plan = get();
        Map<String, Object> body =
                body(plan, "fee", feeBody("OTHER", "Assurance", "ONCE", once(), List.of(price(level1, "20.000"))));
        List<Integer> additions = together(() -> api.post(uri + "/fees", body, OWNER_A, ORG_A));
        assertThat(additions).containsExactlyInAnyOrder(201, 409);
        assertThat(get().get("fees")).hasSize(4);
    }

    // ---------------------------------------------------------------------------------- helpers

    private static String plan(UUID establishmentId, UUID yearId) {
        return ApiCalls.year(establishmentId, yearId) + "/fee-plan";
    }

    private JsonNode created() {
        return Json.body(api.post(uri, Map.of(), OWNER_A, ORG_A)).get("plan");
    }

    private JsonNode get() {
        return ok(api.get(uri, OWNER_A, ORG_A));
    }

    /** Activation by the API is part B: here only the status counts. */
    private JsonNode activate() {
        data.update(
                "UPDATE fee_plan SET status = 'ACTIVE', activated_at = now() WHERE establishment_id = ?",
                ESTABLISHMENT_A1);
        return get();
    }

    private UUID service(UUID tenantId, UUID establishmentId, String name) {
        UUID id = UUID.randomUUID();
        data.update(
                "INSERT INTO school_service (id, tenant_id, establishment_id, type, name_fr) VALUES (?, ?, ?,"
                        + " 'CANTEEN', ?)",
                id,
                tenantId,
                establishmentId,
                name);
        return id;
    }

    private MvcTestResult replace(
            JsonNode plan, String kind, List<Map<String, Object>> periods, List<?> prices, YearMonth from) {
        JsonNode fee = fee(plan, kind);
        Map<String, Object> input =
                feeBody(kind, fee.get("nameFr").asString(), fee.get("rhythm").asString(), periods, prices);
        if (kind.equals("SERVICE")) {
            input.put("schoolServiceId", fee.get("schoolServiceId").asString());
        }
        Map<String, Object> body = body(plan, "fee", input);
        if (from != null) {
            body.put("fromMonth", from.toString());
        }
        return api.put(uri + "/fees/" + fee.get("id").asString(), body, OWNER_A, ORG_A);
    }

    private MvcTestResult rules(
            JsonNode plan, List<?> sibling, Map<String, Object> staff, List<String> siblingFees, YearMonth from) {
        Map<String, Object> rules = new HashMap<>();
        rules.put("sibling", sibling);
        rules.put("staff", staff);
        rules.put("siblingFeeIds", siblingFees);
        rules.put("staffFeeIds", List.of());
        Map<String, Object> body = body(plan, "rules", rules);
        if (from != null) {
            body.put("fromMonth", from.toString());
        }
        return api.put(uri + "/discount-rules", body, OWNER_A, ORG_A);
    }

    private static Map<String, Object> body(JsonNode plan, String key, Object value) {
        Map<String, Object> body = new HashMap<>();
        body.put("version", plan.get("version").asLong());
        body.put(key, value);
        return body;
    }

    private static Map<String, Object> feeBody(
            String kind, String name, String rhythm, List<Map<String, Object>> periods, List<?> prices) {
        Map<String, Object> fee = new HashMap<>();
        fee.put("kind", kind);
        fee.put("nameFr", name);
        fee.put("rhythm", rhythm);
        fee.put("periods", periods);
        fee.put("prices", prices);
        return fee;
    }

    private static List<Map<String, Object>> months(YearMonth first, int count) {
        return IntStream.range(0, count)
                .mapToObj(i -> Map.<String, Object>of("key", first.plusMonths(i).toString()))
                .toList();
    }

    private static List<Map<String, Object>> once() {
        return List.of(Map.of("key", "ONCE", "dueDate", LocalDate.now().toString()));
    }

    private static Map<String, Object> price(UUID levelId, String amount) {
        return Map.of("offeredLevelId", levelId, "amount", amount);
    }

    private List<Map<String, Object>> prices(String first, String second) {
        return List.of(price(level1, first), price(level2, second));
    }

    private static JsonNode ok(MvcTestResult result) {
        assertThat(result.getResponse().getStatus())
                .as(() -> Json.body(result).toString())
                .isBetween(200, 201);
        return Json.body(result);
    }

    private static JsonNode fee(JsonNode plan, String kind) {
        return elements(plan.get("fees")).stream()
                .filter(fee -> fee.get("kind").asString().equals(kind))
                .findFirst()
                .orElseThrow();
    }

    private static List<JsonNode> elements(JsonNode array) {
        return StreamSupport.stream(array.spliterator(), false).toList();
    }

    private static List<String> texts(JsonNode array, String field) {
        return elements(array).stream()
                .map(node -> node.get(field))
                .filter(node -> node != null && !node.isNull())
                .map(JsonNode::asString)
                .toList();
    }

    private static List<Integer> together(java.util.function.Supplier<MvcTestResult> call) {
        List<CompletableFuture<Integer>> calls = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            calls.add(
                    CompletableFuture.supplyAsync(() -> call.get().getResponse().getStatus()));
        }
        return calls.stream().map(CompletableFuture::join).toList();
    }
}
