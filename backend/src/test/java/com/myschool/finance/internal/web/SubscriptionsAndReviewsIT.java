package com.myschool.finance.internal.web;

import static com.myschool.testsupport.EnrollmentTestData.TODAY;
import static com.myschool.testsupport.EnrollmentTestData.YEAR_START;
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
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-104 part C: subscriptions, discounts, corrections, "to verify", access and isolation. */
@TenantIsolationTest
@RequiredArgsConstructor
class SubscriptionsAndReviewsIT {

    private static final YearMonth FIRST = YearMonth.from(YEAR_START);
    private static final YearMonth THIS_MONTH = YearMonth.from(TODAY);
    private static final YearMonth NEXT = THIS_MONTH.plusMonths(1);
    private static final YearMonth LAST = YearMonth.from(TODAY.plusDays(180));
    private static final int LATER = months(FIRST, LAST) - months(FIRST, THIS_MONTH);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;
    private EnrollmentTestData school;
    private StudentTestData students;
    private UUID year;
    private UUID level1;
    private UUID level2;
    private UUID canteen;
    private int matricules;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
        school = new EnrollmentTestData(fixture);
        students = new StudentTestData(fixture);
        year = school.runningYear(ORG_A, ESTABLISHMENT_A1);
        level1 = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_1, "1B");
        level2 = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_2, "2B");
        canteen = service(ESTABLISHMENT_A1, "Cantine");
    }

    // ------------------------------------------------------------------------------------- subscriptions

    // AC-6, AC-20: kept while the plan is a draft; a service without a price refuses the activation, then charged
    @Test
    void subscribe_draftPlan_chargedAtActivation() {
        UUID student = enrolled(students.family(ORG_A), level1);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        assertThat(ok(subscribe(SECRETARY_A1, THIS_MONTH, null, student)).get("content"))
                .hasSize(1);
        assertThat(count("installment")).isZero();

        JsonNode preview = get(planUri() + "/activation-preview", OWNER_A);
        assertThat(preview.get("canActivate").asBoolean()).isFalse();
        assertThat(preview.get("missingPrices").get(0).get("schoolServiceId").asString())
                .isEqualTo(canteen.toString());
        MvcTestResult refused = activation();
        assertProblem(refused, HttpStatus.CONFLICT, "feePlan.incomplete");
        assertThat(Json.body(refused).get("errors").toString()).contains("services[" + canteen + "]");

        canteenFee("90.000", level1, level2);
        ok(activation());
        assertThat(canteenMonths(student)).isEqualTo(LATER + 1);
        JsonNode seen = fees(student, ACCOUNTANT_A1);
        assertThat(seen.get("subscriptions").get(0).get("canEnd").asBoolean()).isFalse();
        assertThat(seen.get("subscriptions").get(0).get("current").asBoolean()).isTrue();
    }

    // AC-18, AC-19, AC-22: several at once, all or none; every refusal names the students
    @Test
    void subscribe_activePlan_severalOrNone() {
        UUID one = enrolled(students.family(ORG_A), level1);
        UUID two = enrolled(students.family(ORG_A), level1);
        UUID unpriced = enrolled(students.family(ORG_A), level2);
        UUID stranger = student(students.family(ORG_A), ESTABLISHMENT_A1);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        canteenFee("90.000", level1);
        ok(activation());

        JsonNode effect = effect(
                one,
                Map.of("action", "SUBSCRIBE", "schoolServiceId", canteen, "fromMonth", NEXT.toString()),
                SECRETARY_A1);
        BigDecimal before = total(one);
        JsonNode added = ok(subscribe(SECRETARY_A1, NEXT, null, one, two));
        assertThat(added.get("content")).hasSize(2);
        assertThat(total(one)).isEqualByComparingTo(money(effect, "totalAfter"));
        assertThat(total(one).subtract(before))
                .isEqualByComparingTo(new BigDecimal("90.000").multiply(BigDecimal.valueOf(LATER)));

        MvcTestResult twice = subscribe(SECRETARY_A1, LAST, null, unpriced, two);
        assertProblem(twice, HttpStatus.CONFLICT, "subscription.overlap");
        assertThat(Json.body(twice).get("errors").toString()).contains("studentIds[1]");
        assertProblem(subscribe(SECRETARY_A1, NEXT, null, unpriced), HttpStatus.CONFLICT, "service.notPriced");
        assertProblem(subscribe(SECRETARY_A1, NEXT, null, stranger), HttpStatus.BAD_REQUEST, "request.invalid");
        assertProblem(subscribe(SECRETARY_A1, FIRST, FIRST, one), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(effect(
                                unpriced,
                                Map.of("action", "SUBSCRIBE", "schoolServiceId", canteen, "fromMonth", NEXT.toString()),
                                OWNER_A)
                        .get("blockedBy")
                        .asString())
                .isEqualTo("service.notPriced");
        assertThat(count("subscription")).isEqualTo(2);
        ok(subscribe(DIRECTOR_A1, FIRST, FIRST, one));
        assertThat(get(subscriptionsUri(), ACCOUNTANT_A1).get("content")).hasSize(3);
        assertThat(fixture.auditRows("subscription.created"))
                .filteredOn(row -> "ok".equals(row.get("outcome")))
                .hasSize(3);
    }

    // AC-21, rule 4, AC-30: ended in the past by a SECRETARY; the DIRECTOR decides, then it is over
    @Test
    void endSubscription_past_toVerify() {
        UUID student = enrolled(students.family(ORG_A), level1);
        activePlan();
        JsonNode item =
                ok(subscribe(OWNER_A, FIRST, null, student)).get("content").get(0);
        String uri = subscriptionUri(item);
        int all = canteenMonths(student);

        JsonNode ended = ok(api.post(
                uri + "/end",
                Map.of("version", item.get("version").asLong(), "lastMonth", FIRST.toString()),
                SECRETARY_A1,
                ORG_A));
        assertThat(ended.get("toMonth").asString()).isEqualTo(FIRST.toString());
        int left = canteenMonths(student);
        assertThat(left).isGreaterThan(1).isLessThan(all);

        JsonNode review = onlyReview(DIRECTOR_A1);
        assertThat(review.get("type").asString()).isEqualTo("DUE_AFTER_SUBSCRIPTION_END");
        assertThat(review.get("installments")).hasSize(left - 1);
        assertProblem(api.get("/api/v1/fee-reviews", SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");

        JsonNode kept = ok(decide(review, "KEEP", null, DIRECTOR_A1));
        assertThat(kept.get("status").asString()).isEqualTo("KEPT");
        assertThat(reviews(DIRECTOR_A1)).isEmpty();
        JsonNode open = ok(decide(kept, "REOPEN", null, DIRECTOR_A1));
        JsonNode done = ok(decide(open, "END", null, DIRECTOR_A1));
        assertThat(done.get("status").asString()).isEqualTo("ENDED");
        assertThat(canteenMonths(student)).isEqualTo(1);
        assertProblem(decide(done, "KEEP", null, DIRECTOR_A1), HttpStatus.CONFLICT, "feeReview.decided");
        assertProblem(decide(review, "END", null, DIRECTOR_A1), HttpStatus.CONFLICT, "resource.conflict");
    }

    // AC-21: a mistake: gone with its amounts; not by a SECRETARY once something is due
    @Test
    void cancelSubscription_mistake() {
        UUID student = enrolled(students.family(ORG_A), level1);
        activePlan();
        BigDecimal before = total(student);
        JsonNode item =
                ok(subscribe(OWNER_A, FIRST, null, student)).get("content").get(0);
        String uri = subscriptionUri(item) + "?version=" + item.get("version");

        assertProblem(api.delete(uri, SECRETARY_A1, ORG_A), HttpStatus.CONFLICT, "installment.alreadyDue");
        assertThat(api.delete(uri, DIRECTOR_A1, ORG_A)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(total(student)).isEqualByComparingTo(before);
        assertThat(count("subscription")).isZero();
        assertProblem(api.delete(uri, DIRECTOR_A1, ORG_A), HttpStatus.NOT_FOUND, "subscription.notFound");
        // the same months again: the same rows come back, never twice
        ok(subscribe(OWNER_A, FIRST, null, student));
        assertThat(canteenMonths(student)).isEqualTo(months(FIRST, LAST));
    }

    // AC-23
    @Test
    void service_withSubscribers_staysActive() {
        UUID student = enrolled(students.family(ORG_A), level1);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        JsonNode item =
                ok(subscribe(OWNER_A, FIRST, null, student)).get("content").get(0);
        String uri = ApiCalls.services(ESTABLISHMENT_A1) + "/" + canteen;

        MvcTestResult refused = api.patch(uri, Map.of("version", 0, "active", false), OWNER_A, ORG_A);
        assertProblem(refused, HttpStatus.CONFLICT, "service.hasSubscribers");
        assertThat(Json.body(refused).get("studentCount").asInt()).isEqualTo(1);
        assertProblem(api.delete(uri + "?version=0", OWNER_A, ORG_A), HttpStatus.CONFLICT, "service.inUse");

        ok(api.post(
                subscriptionUri(item) + "/end",
                Map.of("version", item.get("version").asLong(), "lastMonth", FIRST.toString()),
                OWNER_A,
                ORG_A));
        ok(api.patch(uri, Map.of("version", 0, "active", false), OWNER_A, ORG_A));
        assertProblem(subscribe(OWNER_A, NEXT, null, student), HttpStatus.NOT_FOUND, "service.notFound");
    }

    // AC-19: the same request twice at the same time: one subscription
    @Test
    void concurrency_sameSubscriptionTwice() {
        UUID student = enrolled(students.family(ORG_A), level1);
        activePlan();

        List<Integer> statuses = Stream.of(1, 2, 3)
                .map(i -> CompletableFuture.supplyAsync(() -> subscribe(OWNER_A, THIS_MONTH, null, student)
                        .getResponse()
                        .getStatus()))
                .toList()
                .stream()
                .map(CompletableFuture::join)
                .toList();

        assertThat(statuses).containsExactlyInAnyOrder(201, 409, 409);
        assertThat(canteenMonths(student)).isEqualTo(LATER + 1);
    }

    // ------------------------------------------------------------------------------------- discounts

    // AC-28, AC-29: two children in one action; it replaces the sibling discount, which comes back after it
    @Test
    void individualDiscount_replacesThenEnds() {
        UUID family = students.family(ORG_A);
        UUID first = enrolled(family, level1);
        UUID second = enrolled(family, level1);
        activePlan();
        String tuition = feeId("TUITION");
        Map<String, Object> body = new HashMap<>(Map.of(
                "children",
                List.of(child(first, tuition), child(second, tuition)),
                "value",
                Map.of("rate", "50"),
                "fromMonth",
                NEXT.toString(),
                "reason",
                "Accord du directeur"));
        String uri = StudentCalls.family(family) + "/individual-discounts";
        JsonNode effect = effect(
                second,
                Map.of(
                        "action",
                        "INDIVIDUAL_DISCOUNT",
                        "feeId",
                        tuition,
                        "value",
                        Map.of("rate", "50"),
                        "fromMonth",
                        NEXT.toString()),
                DIRECTOR_A1);
        assertThat(effect.get("periodAmountBefore").asString()).isEqualTo("252.000");
        assertThat(effect.get("periodAmountAfter").asString()).isEqualTo("140.000");

        assertProblem(api.post(uri, body, SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        JsonNode given = ok(api.post(uri, body, DIRECTOR_A1, ORG_A));
        assertThat(given.get("content")).hasSize(2);
        assertThat(total(second)).isEqualByComparingTo(money(effect, "totalAfter"));
        assertThat(tuition(second, THIS_MONTH).get("amount").asString()).isEqualTo("252.000");
        assertThat(tuition(first, NEXT).get("discount").get("type").asString()).isEqualTo("INDIVIDUAL");
        assertProblem(api.post(uri, body, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "studentDiscount.overlap");

        JsonNode mine = elements(fees(second, OWNER_A).get("discounts")).stream()
                .filter(item -> item.get("type").asString().equals("INDIVIDUAL"))
                .findFirst()
                .orElseThrow();
        assertThat(mine.get("reason").asString()).isEqualTo("Accord du directeur");
        ok(endDiscount(mine, NEXT));
        assertThat(tuition(second, NEXT).get("amount").asString()).isEqualTo("140.000");
        assertThat(tuition(second, NEXT.plusMonths(1)).get("amount").asString()).isEqualTo("252.000");
        assertThat(fixture.auditRows("studentDiscount.created").toString()).doesNotContain("Accord");
    }

    // AC-27, AC-30: at once in the caller's school, to decide in the other one; removed: it stays until decided
    @Test
    void staffMark_applyKeepAndEnd() {
        UUID family = students.family(ORG_A);
        UUID here = enrolled(family, level1);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        canteenFee("90.000", level1);
        staffRule(ESTABLISHMENT_A1, year);
        ok(activation());
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID levelA2 = school.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PREPARATORY_7, "7B");
        UUID there = student(family, ESTABLISHMENT_A2);
        school.enrolled(ORG_A, there, ESTABLISHMENT_A2, year2, levelA2, null, YEAR_START);
        plan(ESTABLISHMENT_A2, year2, levelA2, null);
        staffRule(ESTABLISHMENT_A2, year2);
        ok(activation(ESTABLISHMENT_A2, year2));
        String uri = StudentCalls.family(family) + "/staff-mark";
        Map<String, Object> body = Map.of("fromMonth", NEXT.toString());

        JsonNode marked = ok(api.put(uri, body, DIRECTOR_A1, ORG_A));
        assertThat(marked.get("staffMark").get("fromMonth").asString()).isEqualTo(NEXT.toString());
        assertProblem(api.put(uri, body, OWNER_A, ORG_A), HttpStatus.CONFLICT, "family.alreadyStaff");
        assertThat(tuition(here, NEXT).get("amount").asString()).isEqualTo("196.000");
        assertThat(tuition(here, THIS_MONTH).get("amount").asString()).isEqualTo("280.000");
        assertThat(reviews(DIRECTOR_A1)).isEmpty();
        JsonNode added = onlyReview(OWNER_A);
        assertThat(added.get("type").asString()).isEqualTo("STAFF_MARK_ADDED");
        assertThat(added.get("student").get("id").asString()).isEqualTo(there.toString());
        assertProblem(decide(added, "KEEP", null, DIRECTOR_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(decide(added, "END", NEXT, OWNER_A), HttpStatus.BAD_REQUEST, "request.invalid");
        ok(decide(added, "APPLY", NEXT, OWNER_A));
        assertThat(school.count(
                        "SELECT count(*) FROM installment WHERE student_id = ? AND discount_type = 'STAFF'", there))
                .isEqualTo(LATER);

        ok(api.delete(uri + "?version=" + marked.get("staffMark").get("version"), OWNER_A, ORG_A));
        assertThat(tuition(here, NEXT).get("amount").asString()).isEqualTo("196.000");
        assertThat(reviews(OWNER_A))
                .hasSize(2)
                .allSatisfy(item -> assertThat(item.get("type").asString()).isEqualTo("STAFF_MARK_REMOVED"));
        JsonNode mine = onlyReview(DIRECTOR_A1);
        assertProblem(decide(mine, "END", null, DIRECTOR_A1), HttpStatus.BAD_REQUEST, "request.invalid");
        ok(decide(mine, "END", NEXT.plusMonths(1), DIRECTOR_A1));
        assertThat(tuition(here, NEXT).get("amount").asString()).isEqualTo("196.000");
        assertThat(tuition(here, NEXT.plusMonths(1)).get("amount").asString()).isEqualTo("280.000");
        assertThat(reviews(DIRECTOR_A1)).isEmpty();
    }

    // AC-27: a child who arrives in a marked family gets the discount at once
    @Test
    void staffMark_newChild() {
        UUID family = students.family(ORG_A);
        enrolled(family, level1);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        staffRule(ESTABLISHMENT_A1, year);
        ok(activation());
        ok(api.put(
                StudentCalls.family(family) + "/staff-mark",
                Map.of("fromMonth", THIS_MONTH.toString()),
                DIRECTOR_A1,
                ORG_A));

        UUID born = student(family, ESTABLISHMENT_A1);
        enroll(born, level1);

        // staff 30 % is better than sibling 10 %
        assertThat(tuition(born, NEXT).get("discount").get("type").asString()).isEqualTo("STAFF");
        assertThat(tuition(born, NEXT).get("amount").asString()).isEqualTo("196.000");
    }

    // F-102 AC-23: the mark means nothing without its family: it does not stop the deletion
    @Test
    void staffMark_goesWithTheFamily() {
        UUID family = students.family(ORG_A);
        UUID student = student(family, ESTABLISHMENT_A1);
        ok(api.put(
                StudentCalls.family(family) + "/staff-mark",
                Map.of("fromMonth", THIS_MONTH.toString()),
                DIRECTOR_A1,
                ORG_A));

        ok(api.delete(StudentCalls.student(student) + "?version=" + version(student), DIRECTOR_A1, ORG_A));

        assertThat(count("family")).isZero();
        assertThat(count("staff_family")).isZero();
    }

    // Design, Discounts: the first of three leaves: only the third is listed; back again: nobody
    @Test
    void siblingLeft_onlyTheThird() {
        UUID family = students.family(ORG_A);
        UUID first = enrolled(family, level1);
        UUID second = enrolled(family, level1);
        UUID third = enrolled(family, level1);
        activePlan();
        BigDecimal before = total(second, third);

        ok(archive(first, TODAY, SECRETARY_A1));
        JsonNode review = onlyReview(DIRECTOR_A1);
        assertThat(review.get("type").asString()).isEqualTo("SIBLING_LEFT");
        assertThat(review.get("student").get("id").asString()).isEqualTo(third.toString());
        assertThat(review.get("discount").get("childRank").asInt()).isEqualTo(3);
        assertThat(total(second, third)).isEqualByComparingTo(before);

        ok(api.post(StudentCalls.student(first) + "/restore", Map.of("version", version(first)), DIRECTOR_A1, ORG_A));
        assertThat(reviews(DIRECTOR_A1)).isEmpty();

        ok(archive(first, TODAY, SECRETARY_A1));
        ok(decide(onlyReview(DIRECTOR_A1), "END", NEXT, DIRECTOR_A1));
        assertThat(tuition(third, NEXT).get("amount").asString()).isEqualTo("280.000");
        assertThat(tuition(second, NEXT).get("amount").asString()).isEqualTo("252.000");
    }

    // AC-25, AC-30: a brother in another school counts as soon as its plan is active
    @Test
    void siblingLeft_settledByAnotherSchool() {
        UUID family = students.family(ORG_A);
        UUID first = enrolled(family, level1);
        enrolled(family, level1);
        activePlan();
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID levelA2 = school.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PREPARATORY_7, "7B");
        UUID there = student(family, ESTABLISHMENT_A2);
        school.enrolled(ORG_A, there, ESTABLISHMENT_A2, year2, levelA2, null, YEAR_START);
        plan(ESTABLISHMENT_A2, year2, levelA2, null);

        ok(archive(first, TODAY, DIRECTOR_A1));
        assertThat(onlyReview(DIRECTOR_A1).get("type").asString()).isEqualTo("SIBLING_LEFT");
        ok(activation(ESTABLISHMENT_A2, year2));

        assertThat(reviews(DIRECTOR_A1)).isEmpty();
    }

    // AC-36: the amounts follow the student; the discounts are to verify in both families
    @Test
    void moveToFamily_discountsToVerify() {
        UUID family = students.family(ORG_A);
        UUID first = enrolled(family, level1);
        UUID second = enrolled(family, level1);
        UUID third = enrolled(family, level1);
        activePlan();
        BigDecimal before = total(second);
        UUID other = students.family(ORG_A);
        students.guardian(ORG_A, other, StudentTestData.nextPhone());
        enrolled(other, level2);

        ok(api.post(
                StudentCalls.student(second) + "/move-family",
                Map.of("version", version(second), "targetFamilyId", other),
                DIRECTOR_A1,
                ORG_A));

        assertThat(total(second)).isEqualByComparingTo(before);
        assertThat(reviews(DIRECTOR_A1))
                .extracting(
                        item -> item.get("type").asString(),
                        item -> item.get("student").get("id").asString())
                .containsExactlyInAnyOrder(
                        org.assertj.core.groups.Tuple.tuple("FAMILY_CHANGED", second.toString()),
                        org.assertj.core.groups.Tuple.tuple("SIBLING_LEFT", third.toString()));
        assertThat(total(first)).isPositive();
    }

    // ------------------------------------------------------------------------------------- amounts already due

    // Rule 4, AC-37, AC-38: archived in the past by a SECRETARY; decided, or settled by the return
    @Test
    void archive_pastDate_toVerify() {
        UUID decided = enrolled(students.family(ORG_A), level1);
        UUID back = enrolled(students.family(ORG_A), level1);
        activePlan();
        ok(subscribe(OWNER_A, NEXT, null, decided));
        assertThat(effect(decided, Map.of("action", "ARCHIVE", "date", YEAR_START.toString()), SECRETARY_A1)
                        .get("subscriptionsEnded")
                        .asInt())
                .isEqualTo(1);

        ok(archive(decided, YEAR_START, SECRETARY_A1));
        JsonNode review = onlyReview(DIRECTOR_A1);
        assertThat(review.get("type").asString()).isEqualTo("DUE_AFTER_DEPARTURE");
        assertThat(review.get("eventDate").asString()).isEqualTo(YEAR_START.toString());
        assertThat(count("subscription")).isZero();
        ok(decide(review, "END", null, DIRECTOR_A1));
        assertThat(elements(fees(decided, OWNER_A).get("installments")))
                .extracting(row -> row.get("periodKey").asString())
                .containsExactlyInAnyOrder("ONCE", FIRST.toString());

        ok(archive(back, YEAR_START, SECRETARY_A1));
        int asked = onlyReview(DIRECTOR_A1).get("installments").size();
        ok(api.post(StudentCalls.student(back) + "/restore", Map.of("version", version(back)), DIRECTOR_A1, ORG_A));
        // this month is owed again: only the months away are left to decide
        assertThat(onlyReview(DIRECTOR_A1).get("installments").size()).isLessThanOrEqualTo(asked);
        assertThat(elements(onlyReview(DIRECTOR_A1).get("installments")))
                .extracting(row -> row.get("periodKey").asString())
                .doesNotContain(THIS_MONTH.toString());
    }

    // Rule 4, AC-32: a cheaper level with a past date; the decision gives the new price
    @Test
    void levelChange_past_toVerify() {
        UUID student = enrolled(students.family(ORG_A), level2);
        activePlan();
        LocalDate from = YEAR_START.plusDays(1);
        JsonNode enrollment = get(EnrollmentTestData.enrollments(student), OWNER_A)
                .get("content")
                .get(0);
        ok(api.post(
                EnrollmentTestData.placements(
                        student, UUID.fromString(enrollment.get("id").asString())),
                Map.of("version", enrollment.get("version").asLong(), "offeredLevelId", level1, "fromDate", from),
                SECRETARY_A1,
                ORG_A));

        YearMonth second = FIRST.plusMonths(1);
        assertThat(tuition(student, NEXT).get("amount").asString()).isEqualTo("280.000");
        assertThat(tuition(student, second).get("amount").asString()).isEqualTo("300.000");
        JsonNode review = onlyReview(DIRECTOR_A1);
        assertThat(review.get("type").asString()).isEqualTo("DUE_AFTER_LEVEL_CHANGE");
        ok(decide(review, "END", null, DIRECTOR_A1));
        assertThat(tuition(student, second).get("amount").asString()).isEqualTo("280.000");
        assertThat(tuition(student, FIRST).get("amount").asString()).isEqualTo("300.000");
    }

    // AC-40: the first amount stays visible; a price change leaves it alone; the enrollment is then in use
    @Test
    void correctInstallment_staysAndIsVisible() {
        UUID student = enrolled(students.family(ORG_A), level1);
        activePlan();
        JsonNode row = tuition(student, NEXT);
        assertThat(row.get("allowedActions")).hasSize(1);
        assertThat(tuition(student, NEXT, SECRETARY_A1).get("allowedActions")).isEmpty();
        String uri = ApiCalls.establishment(ESTABLISHMENT_A1) + "/installments/"
                + row.get("id").asString() + "/corrections";
        Map<String, Object> body = new HashMap<>(
                Map.of("version", row.get("version").asLong(), "amount", "0.000", "reason", "Erreur de saisie"));
        JsonNode effect = effect(
                student,
                Map.of("action", "CORRECT", "installmentId", row.get("id").asString(), "amount", "0.000"),
                DIRECTOR_A1);
        assertThat(effect.get("difference").asString()).isEqualTo("-280.000");

        assertProblem(api.post(uri, body, SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        JsonNode corrected = ok(api.post(uri, body, DIRECTOR_A1, ORG_A));
        assertThat(corrected.get("amount").asString()).isEqualTo("0.000");
        assertThat(corrected.get("listAmount").asString()).isEqualTo("280.000");
        assertThat(corrected.get("corrections").get(0).get("before").asString()).isEqualTo("280.000");
        assertThat(corrected.get("corrections").get(0).get("reason").asString()).isEqualTo("Erreur de saisie");
        assertProblem(api.post(uri, body, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(effect(student, Map.of("action", "CHANGE_LEVEL", "offeredLevelId", level2), OWNER_A)
                        .get("correctedKept")
                        .asInt())
                .isEqualTo(1);
        assertThat(effect(student, Map.of("action", "CANCEL_ENROLLMENT"), OWNER_A)
                        .get("blockedBy")
                        .asString())
                .isEqualTo("enrollment.inUse");

        ok(archive(student, TODAY, OWNER_A));
        body.put("version", corrected.get("version").asLong() + 1);
        assertProblem(api.post(uri, body, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "installment.cancelled");
        assertThat(fixture.auditRows("installment.corrected").toString()).doesNotContain("Erreur", "280");
    }

    // AC-39: a subscription stops the cancel, even while the plan is a draft; AC-37: not the archive
    @Test
    void cancelEnrollment_subscribed_inUse_archiveNot() {
        UUID student = enrolled(students.family(ORG_A), level1);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        ok(subscribe(SECRETARY_A1, THIS_MONTH, null, student));
        JsonNode enrollment = get(EnrollmentTestData.enrollments(student), OWNER_A)
                .get("content")
                .get(0);
        String uri = EnrollmentTestData.enrollment(
                        student, UUID.fromString(enrollment.get("id").asString()))
                + "?version=" + enrollment.get("version");
        assertProblem(api.delete(uri, OWNER_A, ORG_A), HttpStatus.CONFLICT, "enrollment.inUse");

        UUID nextYear = school.nextYear(ORG_A, ESTABLISHMENT_A1);
        UUID nextLevel = school.level(ORG_A, ESTABLISHMENT_A1, nextYear, CatalogIds.PRIMARY_2, "2B");
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, nextYear, nextLevel, null, TODAY.plusDays(250));
        ok(api.post(
                ApiCalls.year(ESTABLISHMENT_A1, nextYear) + "/school-services/" + canteen + "/subscriptions",
                Map.of(
                        "studentIds",
                        List.of(student),
                        "fromMonth",
                        YearMonth.from(TODAY.plusDays(250)).toString()),
                SECRETARY_A1,
                ORG_A));

        ok(archive(student, TODAY, SECRETARY_A1));

        assertThat(count("subscription")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM subscription WHERE to_month IS NULL"))
                .isZero();
    }

    // ------------------------------------------------------------------------------------- isolation

    // AC-41, AC-43: another organization finds nothing; every row has its tenant
    @Test
    void isolation_otherOrganization() {
        UUID family = students.family(ORG_A);
        UUID student = enrolled(family, level1);
        UUID brother = enrolled(family, level1);
        activePlan();
        JsonNode item =
                ok(subscribe(OWNER_A, FIRST, null, student)).get("content").get(0);
        ok(api.put(
                StudentCalls.family(family) + "/staff-mark",
                Map.of("fromMonth", THIS_MONTH.toString()),
                OWNER_A,
                ORG_A));
        ok(archive(student, TODAY, SECRETARY_A1));
        JsonNode review = onlyReview(OWNER_A);
        String row = tuition(brother, NEXT).get("id").asString();
        String discount =
                fees(brother, OWNER_A).get("discounts").get(0).get("id").asString();
        String b1 = ApiCalls.establishment(ESTABLISHMENT_B1);
        UUID yearB = school.runningYear(ORG_B, ESTABLISHMENT_B1);

        assertThat(get("/api/v1/fee-reviews", OWNER_B, ORG_B).get("content")).isEmpty();
        assertProblem(
                api.get(
                        ApiCalls.year(ESTABLISHMENT_B1, yearB) + "/school-services/" + canteen + "/subscriptions",
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "service.notFound");
        assertProblem(
                api.post(
                        b1 + "/subscriptions/" + item.get("id").asString() + "/end",
                        Map.of("version", 0, "lastMonth", FIRST.toString()),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "subscription.notFound");
        assertProblem(
                api.post(
                        b1 + "/installments/" + row + "/corrections",
                        Map.of("version", 0, "amount", "0.000", "reason", "x"),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "installment.notFound");
        assertProblem(
                api.post(
                        b1 + "/student-discounts/" + discount + "/end",
                        Map.of("version", 0, "lastMonth", FIRST.toString()),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "studentDiscount.notFound");
        assertProblem(
                api.put(
                        b1 + "/fee-reviews/" + review.get("id").asString() + "/decision",
                        Map.of("version", 0, "decision", "KEEP"),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "feeReview.notFound");
        // the same record through another establishment of the same organization
        assertProblem(
                api.put(
                        ApiCalls.establishment(ESTABLISHMENT_A2) + "/fee-reviews/"
                                + review.get("id").asString() + "/decision",
                        Map.of("version", 0, "decision", "KEEP"),
                        OWNER_A,
                        ORG_A),
                HttpStatus.NOT_FOUND,
                "feeReview.notFound");
        assertProblem(
                api.put(
                        StudentCalls.family(family) + "/staff-mark",
                        Map.of("fromMonth", THIS_MONTH.toString()),
                        OWNER_B,
                        ORG_B),
                HttpStatus.NOT_FOUND,
                "family.notFound");
        for (String table : List.of("subscription", "staff_family", "student_discount", "fee_review")) {
            assertThat(school.count("SELECT count(*) FROM " + table)).as(table).isPositive();
            assertThat(school.count("SELECT count(*) FROM " + table + " WHERE tenant_id <> ?", ORG_A))
                    .as(table)
                    .isZero();
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private static int months(YearMonth from, YearMonth to) {
        return (int) from.until(to, java.time.temporal.ChronoUnit.MONTHS) + 1;
    }

    private UUID service(UUID establishment, String name) {
        UUID id = UUID.randomUUID();
        school.update(
                "INSERT INTO school_service (id, tenant_id, establishment_id, type, name_fr) VALUES (?, ?, ?,"
                        + " 'CANTEEN', ?)",
                id,
                ORG_A,
                establishment,
                name);
        return id;
    }

    private String planUri() {
        return ApiCalls.year(ESTABLISHMENT_A1, year) + "/fee-plan";
    }

    /** Tuition 280 and 300, canteen 90, sibling 10 and 15 %, active. */
    private void activePlan() {
        plan(ESTABLISHMENT_A1, year, level1, level2);
        canteenFee("90.000", level1, level2);
        ok(activation());
    }

    private void plan(UUID establishment, UUID yearId, UUID first, @Nullable UUID second) {
        String uri = ApiCalls.year(establishment, yearId) + "/fee-plan";
        ok(api.post(uri, Map.of(), OWNER_A, ORG_A));
        put(uri, "REGISTRATION", prices("150.000", first, "150.000", second));
        put(uri, "TUITION", prices("280.000", first, "300.000", second));
        rules(uri, null);
    }

    /** Staff 30 % on the tuition. */
    private void staffRule(UUID establishment, UUID yearId) {
        rules(ApiCalls.year(establishment, yearId) + "/fee-plan", "30");
    }

    private void rules(String uri, @Nullable String staff) {
        JsonNode plan = get(uri, OWNER_A);
        List<String> tuition = List.of(fee(plan, "TUITION").get("id").asString());
        Map<String, Object> rules = new HashMap<>(Map.of(
                "sibling",
                List.of(Map.of("childRank", 2, "rate", "10"), Map.of("childRank", 3, "rate", "15")),
                "siblingFeeIds",
                tuition,
                "staffFeeIds",
                staff == null ? List.of() : tuition));
        if (staff != null) {
            rules.put("staff", Map.of("rate", staff));
        }
        ok(api.put(
                uri + "/discount-rules",
                Map.of("version", plan.get("version").asLong(), "rules", rules),
                OWNER_A,
                ORG_A));
    }

    private static List<Map<String, Object>> prices(String one, UUID first, String two, @Nullable UUID second) {
        List<Map<String, Object>> prices = new ArrayList<>(List.of(Map.of("offeredLevelId", first, "amount", one)));
        if (second != null) {
            prices.add(Map.of("offeredLevelId", second, "amount", two));
        }
        return prices;
    }

    private void put(String uri, String kind, List<Map<String, Object>> prices) {
        JsonNode plan = get(uri, OWNER_A);
        JsonNode fee = fee(plan, kind);
        Map<String, Object> input = Map.of(
                "kind",
                kind,
                "nameFr",
                fee.get("nameFr").asString(),
                "rhythm",
                fee.get("rhythm").asString(),
                "periods",
                elements(fee.get("periods")).stream()
                        .map(p -> Map.of("key", p.get("key").asString()))
                        .toList(),
                "prices",
                prices);
        ok(api.put(
                uri + "/fees/" + fee.get("id").asString(),
                Map.of("version", plan.get("version").asLong(), "fee", input),
                OWNER_A,
                ORG_A));
    }

    private void canteenFee(String amount, UUID... levels) {
        Map<String, Object> input = Map.of(
                "kind",
                "SERVICE",
                "schoolServiceId",
                canteen,
                "nameFr",
                "Cantine",
                "rhythm",
                "MONTH",
                "periods",
                Stream.iterate(FIRST, m -> !m.isAfter(LAST), m -> m.plusMonths(1))
                        .map(m -> Map.of("key", m.toString()))
                        .toList(),
                "prices",
                Stream.of(levels)
                        .map(level -> Map.of("offeredLevelId", level, "amount", amount))
                        .toList());
        // a new plan has a fee for each active service, without price
        JsonNode plan = get(planUri(), OWNER_A);
        ok(api.put(
                planUri() + "/fees/" + fee(plan, "SERVICE").get("id").asString(),
                Map.of("version", plan.get("version").asLong(), "fee", input),
                OWNER_A,
                ORG_A));
    }

    private MvcTestResult activation() {
        return activation(ESTABLISHMENT_A1, year);
    }

    private MvcTestResult activation(UUID establishment, UUID yearId) {
        String uri = ApiCalls.year(establishment, yearId) + "/fee-plan";
        return api.post(
                uri + "/activate",
                Map.of("version", get(uri, OWNER_A).get("version").asLong(), "lateStudents", "BILLING_START"),
                OWNER_A,
                ORG_A);
    }

    private UUID student(UUID family, UUID establishment) {
        return students.student(ORG_A, family, establishment, "S-%03d".formatted(++matricules));
    }

    private UUID enrolled(UUID family, UUID level) {
        UUID student = student(family, ESTABLISHMENT_A1);
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, year, level, null, YEAR_START);
        return student;
    }

    private void enroll(UUID student, UUID level) {
        ok(api.post(
                EnrollmentTestData.enrollments(student),
                Map.of("academicYearId", year, "offeredLevelId", level),
                OWNER_A,
                ORG_A));
    }

    private String subscriptionsUri() {
        return ApiCalls.year(ESTABLISHMENT_A1, year) + "/school-services/" + canteen + "/subscriptions";
    }

    private static String subscriptionUri(JsonNode item) {
        return ApiCalls.establishment(ESTABLISHMENT_A1) + "/subscriptions/"
                + item.get("id").asString();
    }

    private MvcTestResult subscribe(TestUser user, YearMonth from, @Nullable YearMonth to, UUID... ids) {
        Map<String, Object> body = new HashMap<>(Map.of("studentIds", List.of(ids), "fromMonth", from.toString()));
        if (to != null) {
            body.put("toMonth", to.toString());
        }
        return api.post(subscriptionsUri(), body, user, ORG_A);
    }

    private MvcTestResult endDiscount(JsonNode discount, YearMonth last) {
        return api.post(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/student-discounts/"
                        + discount.get("id").asString() + "/end",
                Map.of("version", discount.get("version").asLong(), "lastMonth", last.toString()),
                DIRECTOR_A1,
                ORG_A);
    }

    private Map<String, Object> child(UUID student, String feeId) {
        return Map.of("studentId", student, "academicYearId", year, "feeId", feeId);
    }

    private List<JsonNode> reviews(TestUser user) {
        return elements(get("/api/v1/fee-reviews", user).get("content"));
    }

    private JsonNode onlyReview(TestUser user) {
        List<JsonNode> open = reviews(user);
        assertThat(open).hasSize(1);
        return open.getFirst();
    }

    private MvcTestResult decide(JsonNode review, String decision, @Nullable YearMonth from, TestUser user) {
        Map<String, Object> body =
                new HashMap<>(Map.of("version", review.get("version").asLong(), "decision", decision));
        if (from != null) {
            body.put("fromMonth", from.toString());
        }
        return api.put(
                ApiCalls.establishment(UUID.fromString(
                                review.get("establishment").get("id").asString()))
                        + "/fee-reviews/" + review.get("id").asString() + "/decision",
                body,
                user,
                ORG_A);
    }

    private MvcTestResult archive(UUID student, LocalDate on, TestUser user) {
        return api.post(
                StudentCalls.student(student) + "/archive",
                Map.of("version", version(student), "archivedOn", on, "reason", "LEFT"),
                user,
                ORG_A);
    }

    private long version(UUID student) {
        return get(StudentCalls.student(student), OWNER_A).get("version").asLong();
    }

    private String feesUri(UUID student) {
        return ApiCalls.year(ESTABLISHMENT_A1, year) + "/student-fees/" + student;
    }

    private JsonNode fees(UUID student, TestUser user) {
        return get(feesUri(student), user);
    }

    private JsonNode effect(UUID student, Map<String, Object> body, TestUser user) {
        return ok(api.post(feesUri(student) + "/effects", body, user, ORG_A));
    }

    private JsonNode tuition(UUID student, YearMonth month) {
        return tuition(student, month, OWNER_A);
    }

    private JsonNode tuition(UUID student, YearMonth month, TestUser user) {
        return elements(fees(student, user).get("installments")).stream()
                .filter(row -> row.get("kind").asString().equals("TUITION")
                        && row.get("periodKey").asString().equals(month.toString()))
                .findFirst()
                .orElseThrow();
    }

    private int canteenMonths(UUID student) {
        return (int) elements(fees(student, OWNER_A).get("installments")).stream()
                .filter(row -> row.get("kind").asString().equals("SERVICE"))
                .count();
    }

    private String feeId(String kind) {
        return fee(get(planUri(), OWNER_A), kind).get("id").asString();
    }

    private static JsonNode fee(JsonNode plan, String kind) {
        return elements(plan.get("fees")).stream()
                .filter(fee -> fee.get("kind").asString().equals(kind))
                .findFirst()
                .orElseThrow();
    }

    private BigDecimal total(UUID... ids) {
        return Stream.of(ids).map(id -> money(fees(id, OWNER_A), "total")).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private long count(String table) {
        return school.count("SELECT count(*) FROM " + table);
    }

    private JsonNode get(String uri, TestUser user) {
        return get(uri, user, ORG_A);
    }

    private JsonNode get(String uri, TestUser user, UUID tenant) {
        return ok(api.get(uri, user, tenant));
    }

    private static BigDecimal money(JsonNode node, String field) {
        return new BigDecimal(node.get(field).asString());
    }

    private static List<JsonNode> elements(JsonNode array) {
        return StreamSupport.stream(array.spliterator(), false).toList();
    }

    private static JsonNode ok(MvcTestResult result) {
        int status = result.getResponse().getStatus();
        assertThat(status).as(() -> status + " " + Json.body(result)).isBetween(200, 201);
        return Json.body(result);
    }
}
