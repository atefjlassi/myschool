package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * "À vérifier" when the change is reversed (F-105 AC-31, F-104 rule 4): an item loses the installments that are owed
 * again, and "Libérer" never touches them, also in an item kept before and opened again.
 */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class StaleReviewsIT {

    private static final LocalDate FIRST_OF_OCTOBER = LocalDate.of(2026, 10, 1);
    private static final LocalDate DECEMBER = LocalDate.of(2026, 12, 10);
    private static final YearMonth OCTOBER = YearMonth.of(2026, 10);
    private static final YearMonth NOVEMBER = YearMonth.of(2026, 11);
    private static final YearMonth JANUARY = YearMonth.of(2027, 1);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    // ------------------------------------------------------------------------------------- subscription

    @Test
    void paid_subscribedAgain_itemGone() {
        payTheYear();
        endCanteen();
        assertThat(onlyReview().get("installments")).hasSize(8);

        school.subscribe(NOVEMBER, school.child2);

        assertThat(reviews()).isEmpty();
        assertThat(canteenMonths()).isEqualTo(9);
        assertCredit("0.000");
    }

    // again from January only: November and December are still to decide, and only they are released
    @Test
    void paid_subscribedAgainLater_restToDecide() {
        payTheYear();
        endCanteen();

        school.subscribe(JANUARY, school.child2);

        assertThat(periods(onlyReview())).containsExactly("2026-11", "2026-12");
        end(onlyReview(), "180.000");
        assertThat(canteenMonths()).isEqualTo(7);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void subscribedAgain_keptItemOpenedAgain_nothingToEnd(boolean paid) {
        if (paid) {
            payTheYear();
        }
        clock.set(DECEMBER);
        endCanteen();
        JsonNode kept = ok(decide(onlyReview(), "KEEP"));
        school.subscribe(NOVEMBER, school.child2);

        assertNothingToEnd(reopen(kept));

        assertThat(canteenMonths()).isEqualTo(9);
    }

    @Test
    void paid_subscribedAgainLater_keptItemOpenedAgain_onlyTheRest() {
        payTheYear();
        endCanteen();
        JsonNode kept = ok(decide(onlyReview(), "KEEP"));
        school.subscribe(JANUARY, school.child2);

        end(reopen(kept), "180.000");

        assertThat(canteenMonths()).isEqualTo(7);
    }

    // F-104: months already due, not paid
    @Test
    void due_subscribedAgain_itemGone() {
        clock.set(DECEMBER);
        endCanteen();
        assertThat(onlyReview().get("type").asString()).isEqualTo("DUE_AFTER_SUBSCRIPTION_END");
        assertThat(periods(onlyReview())).containsExactly("2026-11", "2026-12");

        school.subscribe(NOVEMBER, school.child2);

        assertThat(reviews()).isEmpty();
        assertThat(canteenMonths()).isEqualTo(9);
    }

    @Test
    void due_subscribedAgainLater_restToDecide() {
        clock.set(DECEMBER);
        endCanteen();

        school.subscribe(YearMonth.of(2026, 12), school.child2);

        assertThat(periods(onlyReview())).containsExactly("2026-11");
        end(onlyReview(), "0.000");
        assertThat(canteenMonths()).isEqualTo(8);
    }

    // ------------------------------------------------------------------------------------- level

    @Test
    void paid_levelPutBack_itemGone() {
        payTheYear();
        level(school.level2, null, null, SECRETARY_A1);
        assertThat(onlyReview().get("installments")).hasSize(9);

        level(school.level, null, null, SECRETARY_A1);

        assertThat(reviews()).isEmpty();
        assertThat(tuition("280.000")).isEqualTo(10);
        assertCredit("0.000");
    }

    // back in December: the months begun at the other level are still to decide
    @Test
    void paid_levelPutBackLater_restToDecide() {
        payTheYear();
        level(school.level2, null, null, SECRETARY_A1);
        clock.set(DECEMBER);

        level(school.level, null, null, SECRETARY_A1);

        assertThat(periods(onlyReview())).containsExactly("2026-10", "2026-11", "2026-12");
        end(onlyReview(), "240.000");
        assertThat(tuition("280.000")).isEqualTo(7);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void levelPutBack_keptItemOpenedAgain_nothingToEnd(boolean paid) {
        if (paid) {
            payTheYear();
        }
        clock.set(DECEMBER);
        level(school.level2, FIRST_OF_OCTOBER, null, SECRETARY_A1);
        JsonNode kept = ok(decide(onlyReview(), "KEEP"));
        level(school.level, FIRST_OF_OCTOBER, null, DIRECTOR_A1);

        assertNothingToEnd(reopen(kept));

        assertThat(tuition("280.000")).isEqualTo(10);
    }

    // put back from a month chosen by the DIRECTOR, before the day of the change
    @Test
    void levelPutBack_fromAnEarlierMonth_keptItemOpenedAgain_nothingToEnd() {
        payTheYear();
        level(school.level2, null, null, SECRETARY_A1);
        JsonNode kept = ok(decide(onlyReview(), "KEEP"));
        clock.set(DECEMBER);
        level(school.level, null, OCTOBER, DIRECTOR_A1);
        assertThat(reviews()).isEmpty();

        assertNothingToEnd(reopen(kept));
    }

    @Test
    void due_levelPutBack_itemGone() {
        clock.set(DECEMBER);
        level(school.level2, FIRST_OF_OCTOBER, null, SECRETARY_A1);
        assertThat(onlyReview().get("type").asString()).isEqualTo("DUE_AFTER_LEVEL_CHANGE");
        assertThat(periods(onlyReview())).containsExactly("2026-10", "2026-11", "2026-12");

        level(school.level, FIRST_OF_OCTOBER, null, SECRETARY_A1);

        assertThat(reviews()).isEmpty();
        assertThat(tuition("280.000")).isEqualTo(10);
    }

    // a third level: each month has the price of the level it had
    @Test
    void paid_thirdLevel_eachItemItsMonths() {
        UUID third = school.thirdLevel();
        payTheYear();
        level(school.level2, null, null, SECRETARY_A1);
        clock.set(DECEMBER);

        level(third, null, null, SECRETARY_A1);

        assertThat(reviews()).hasSize(2);
        JsonNode second = reviews().stream()
                .filter(item -> periods(item).contains("2026-10"))
                .findFirst()
                .orElseThrow();
        assertThat(periods(second)).containsExactly("2026-10", "2026-11", "2026-12");
        end(second, "240.000");
        end(onlyReview(), "1320.000");
        assertThat(tuition("200.000")).isEqualTo(3);
        assertThat(tuition("100.000")).isEqualTo(6);
    }

    // the same months went from the second to the third level: the item of the second one has no say any more
    @Test
    void paid_thirdLevel_keptItemOfTheSecond_nothingToEnd() {
        UUID third = school.thirdLevel();
        payTheYear();
        level(school.level2, null, null, SECRETARY_A1);
        JsonNode kept = ok(decide(onlyReview(), "KEEP"));
        level(third, null, null, SECRETARY_A1);
        JsonNode item = onlyReview();
        assertThat(item.get("installments")).hasSize(9);

        assertNothingToEnd(reopen(kept));

        end(item, "1620.000");
        assertThat(tuition("100.000")).isEqualTo(9);
    }

    // ------------------------------------------------------------------------------------- departure

    @Test
    void paid_restored_keptItemOpenedAgain_nothingToEnd() {
        payTheYear();
        archive();
        JsonNode kept = ok(decide(onlyReview(), "KEEP"));
        restore();

        assertNothingToEnd(reopen(kept));

        assertThat(tuition("280.000")).isEqualTo(10);
    }

    // back in December: October and November were not owed
    @Test
    void paid_restoredLater_onlyTheMonthsAway() {
        payTheYear();
        archive();
        JsonNode kept = ok(decide(onlyReview(), "KEEP"));
        clock.set(DECEMBER);
        restore();

        end(reopen(kept), "560.000");

        assertThat(tuition("280.000")).isEqualTo(8);
    }

    // a level change still to decide is not settled by leaving and coming back the same day
    @Test
    void due_levelChanged_archivedAndRestored_stillToDecide() {
        clock.set(DECEMBER);
        level(school.level2, FIRST_OF_OCTOBER, null, SECRETARY_A1);
        archive();
        restore();

        assertThat(periods(onlyReview())).containsExactly("2026-10", "2026-11", "2026-12");
        end(onlyReview(), "0.000");
        assertThat(tuition("200.000")).isEqualTo(9);
    }

    // ------------------------------------------------------------------------------------- back at another level

    // Gap 13: paid in full, moved away and back at a cheaper level: to decide; "Libérer" gives credit
    @Test
    void paid_backAtAnotherLevel_toDecide_releaseGivesCredit() {
        payTheYear();
        moveAwayAndBack(school.level2);

        JsonNode item = onlyReview();
        assertThat(item.get("type").asString()).isEqualTo("PAID_AFTER_LEVEL_CHANGE");
        assertThat(item.get("status").asString()).isEqualTo("OPEN");
        assertThat(item.get("eventDate").asString()).isEqualTo("2026-09-20");
        assertThat(item.get("installments")).hasSize(9);
        // the return itself moved nothing
        assertCredit("0.000");
        assertThat(tuition("280.000")).isEqualTo(10);
        end(item, "720.000");
        assertThat(tuition("200.000")).isEqualTo(9);
        assertThat(balance().get("refundableCredit").asString()).isEqualTo("720.000");
    }

    // enrolled again by a SECRETARY, after a restore at a level that was closed meanwhile
    @Test
    void paid_enrolledAgainAtAnotherLevel_toDecide() {
        payTheYear();
        archive();
        school.update("UPDATE offered_level SET active = false WHERE id = ?", school.level);
        restore();
        ok(school.api.post(
                EnrollmentTestData.enrollments(school.child1),
                Map.of("academicYearId", school.year, "offeredLevelId", school.level2),
                SECRETARY_A1,
                ORG_A));

        JsonNode item = onlyReview();
        assertThat(item.get("type").asString()).isEqualTo("PAID_AFTER_LEVEL_CHANGE");
        assertThat(item.get("createdBy").get("displayName").asString()).isEqualTo("Secretary A1");
        assertThat(item.get("installments")).hasSize(9);
        end(item, "720.000");
    }

    // a dearer level: what is missing is due
    @Test
    void paid_backAtADearerLevel_releaseGivesAnAmountDue() {
        level(school.level2, null, null, OWNER_A);
        school.paid(List.of(cash("5710.000")));
        assertThat(balance().get("left").asString()).isEqualTo("0.000");
        moveAwayAndBack(school.level);

        assertThat(onlyReview().get("installments")).hasSize(9);
        assertThat(balance().get("left").asString()).isEqualTo("0.000");
        end(onlyReview(), "0.000");

        assertThat(balance().get("left").asString()).isEqualTo("720.000");
        assertThat(tuition("280.000")).isEqualTo(10);
    }

    // one month paid in part: to decide; the others were not paid: the new price at once
    @Test
    void partlyPaid_backAtAnotherLevel_onlyThePaidMonth() {
        payOctober(cash("250.000"));
        moveAwayAndBack(school.level2);

        assertThat(periods(onlyReview())).containsExactly("2026-10");
        assertThat(tuition("200.000")).isEqualTo(8);
        assertThat(tuition("280.000")).isEqualTo(2);
        // 250 on a month of 200: 50 too much
        end(onlyReview(), "50.000");
        assertThat(tuition("200.000")).isEqualTo(9);
    }

    @Test
    void covered_backAtAnotherLevel_creditNotRefundable() {
        payOctober(cheque("280.000", "7", "2026-10-05"));
        moveAwayAndBack(school.level2);

        assertThat(periods(onlyReview())).containsExactly("2026-10");
        end(onlyReview(), "80.000");
        assertThat(balance().get("covered").asString()).isEqualTo("200.000");
        assertThat(balance().get("refundableCredit").asString()).isEqualTo("0.000");
    }

    // the same price at both levels: nothing to decide
    @Test
    void paid_backAtAnotherLevel_samePrice_noItem() {
        school.update("UPDATE fee_price SET amount = 280 WHERE offered_level_id = ? AND amount = 200", school.level2);
        payTheYear();
        JsonNode before = balance();
        moveAwayAndBack(school.level2);

        assertThat(reviews()).isEmpty();
        assertThat(balance()).isEqualTo(before);
        assertThat(tuition("280.000")).isEqualTo(10);
    }

    @Test
    void paid_backAtTheSameLevel_noItem() {
        payTheYear();
        JsonNode before = balance();
        moveAwayAndBack(school.level);

        assertThat(reviews()).isEmpty();
        assertThat(balance()).isEqualTo(before);
    }

    @Test
    void notPaid_backAtAnotherLevel_newPriceAtOnce() {
        moveAwayAndBack(school.level2);

        assertThat(reviews()).isEmpty();
        assertThat(tuition("200.000")).isEqualTo(9);
        assertThat(tuition("280.000")).isEqualTo(1);
    }

    // "Garder": the paid months keep their price; opened again, "Libérer" still works
    @Test
    void paid_backAtAnotherLevel_kept_nothingChanges() {
        payTheYear();
        moveAwayAndBack(school.level2);
        JsonNode before = balance();

        JsonNode kept = ok(decide(onlyReview(), "KEEP"));

        assertThat(reviews()).isEmpty();
        assertThat(balance()).isEqualTo(before);
        assertThat(tuition("280.000")).isEqualTo(10);
        end(reopen(kept), "720.000");
    }

    // a level change still to decide when the student leaves: it is still to decide after the return
    @Test
    void paid_levelChangedToDecide_archivedAndRestored_everyMonthStillToDecide() {
        payTheYear();
        level(school.level2, null, null, SECRETARY_A1);
        clock.set(DECEMBER);
        archive();
        restore();

        assertThat(reviews())
                .hasSize(2)
                .allSatisfy(item -> assertThat(item.get("type").asString()).isEqualTo("PAID_AFTER_LEVEL_CHANGE"));
        assertThat(reviews().stream().flatMap(item -> periods(item).stream()).sorted())
                .containsExactly(
                        "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
                        "2027-06");
        ok(decide(reviews().getFirst(), "END"));
        end(onlyReview(), "720.000");
        assertThat(tuition("200.000")).isEqualTo(9);
    }

    // decided "Garder" for this level before the student left: not asked again
    @Test
    void paid_levelChangeKept_archivedAndRestored_notAskedAgain() {
        payTheYear();
        level(school.level2, null, null, SECRETARY_A1);
        ok(decide(onlyReview(), "KEEP"));
        archive();
        restore();

        assertThat(reviews()).isEmpty();
        assertThat(tuition("280.000")).isEqualTo(10);
        assertCredit("0.000");
    }

    // an amount typed by hand is left alone, as in a level change
    @Test
    void corrected_backAtAnotherLevel_leftAlone() {
        school.update(
                "UPDATE installment SET corrected = true, amount = 250 WHERE id = ?",
                school.installment(school.child1, "TUITION", "2026-10"));
        school.paid(List.of(cash("6400.000")));
        moveAwayAndBack(school.level2);

        assertThat(periods(onlyReview())).hasSize(8).doesNotContain("2026-10");
    }

    // ---------------------------------------------------------------------------------- helpers

    /** Child 1 goes to A2 and comes back the same day, at this level. */
    private void moveAwayAndBack(UUID level) {
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/change-establishment",
                Map.of("version", studentVersion(), "establishmentId", ESTABLISHMENT_A2),
                OWNER_A,
                ORG_A));
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/change-establishment",
                Map.of(
                        "version",
                        studentVersion(),
                        "establishmentId",
                        ESTABLISHMENT_A1,
                        "enrollment",
                        Map.of("offeredLevelId", level)),
                OWNER_A,
                ORG_A));
    }

    /** This amount on October of child 1, nothing else. */
    private void payOctober(Map<String, Object> means) {
        String october = school.installment(school.child1, "TUITION", "2026-10").toString();
        ok(school.record(
                school.request(
                        school.family,
                        List.of(means),
                        List.of(PaymentSchool.line(october, means.get("amount").toString(), "280.000"))),
                OWNER_A));
    }

    private void payTheYear() {
        school.paid(List.of(cash("6430.000")));
        assertCredit("0.000");
    }

    /** Of child 2, after October, by a SECRETARY. */
    private void endCanteen() {
        JsonNode item = school.get(
                        ApiCalls.year(ESTABLISHMENT_A1, school.year) + "/student-fees/" + school.child2, OWNER_A)
                .get("subscriptions")
                .get(0);
        ok(school.api.post(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/subscriptions/"
                        + item.get("id").asString() + "/end",
                Map.of("version", item.get("version").asLong(), "lastMonth", OCTOBER.toString()),
                SECRETARY_A1,
                ORG_A));
    }

    /** Of child 1. */
    private void level(UUID level, @Nullable LocalDate from, @Nullable YearMonth feesFrom, TestUser user) {
        JsonNode enrollment = school.get(EnrollmentTestData.enrollments(school.child1), OWNER_A)
                .get("content")
                .get(0);
        Map<String, Object> body = new HashMap<>();
        body.put("version", enrollment.get("version").asLong());
        body.put("offeredLevelId", level);
        if (from != null) {
            body.put("fromDate", from);
        }
        if (feesFrom != null) {
            body.put("feesFromMonth", feesFrom.toString());
        }
        ok(school.api.post(
                EnrollmentTestData.placements(
                        school.child1, UUID.fromString(enrollment.get("id").asString())),
                body,
                user,
                ORG_A));
    }

    /** Child 1, today. */
    private void archive() {
        LocalDate today = LocalDate.now(clock.withZone(ZoneId.of("Africa/Tunis")));
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/archive",
                Map.of("version", studentVersion(), "archivedOn", today, "reason", "LEFT"),
                SECRETARY_A1,
                ORG_A));
    }

    private void restore() {
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/restore", Map.of("version", studentVersion()), OWNER_A, ORG_A));
    }

    private long studentVersion() {
        return school.get(StudentCalls.student(school.child1), OWNER_A)
                .get("version")
                .asLong();
    }

    private List<JsonNode> reviews() {
        return elements(school.get("/api/v1/fee-reviews", OWNER_A).get("content")).stream()
                // not the discounts of a brother
                .filter(item -> item.get("type").asString().contains("_AFTER_"))
                .toList();
    }

    private JsonNode onlyReview() {
        assertThat(reviews()).hasSize(1);
        return reviews().getFirst();
    }

    private static List<String> periods(JsonNode review) {
        return elements(review.get("installments")).stream()
                .map(item -> item.get("periodKey").asString())
                .sorted()
                .toList();
    }

    private JsonNode reopen(JsonNode kept) {
        return ok(decide(kept, "REOPEN"));
    }

    /** With the version of now: reversing a change can write the item again. */
    private MvcTestResult decide(JsonNode review, String decision) {
        String id = review.get("id").asString();
        return school.api.put(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/fee-reviews/" + id + "/decision",
                Map.of(
                        "version",
                        school.count("SELECT version FROM fee_review WHERE id = ?::uuid", id),
                        "decision",
                        decision),
                DIRECTOR_A1,
                ORG_A);
    }

    private JsonNode releaseEffect(JsonNode review) {
        return ok(school.effect(
                Map.of(
                        "action",
                        "RELEASE_REVIEW",
                        "feeReviewId",
                        review.get("id").asString()),
                OWNER_A));
    }

    /** "Libérer" does what its preview said; the credit of the family is then {@code credit}. */
    private void end(JsonNode review, String credit) {
        JsonNode effect = releaseEffect(review);
        assertThat(effect.get("blockedBy").isNull()).isTrue();
        assertThat(ok(decide(review, "END")).get("status").asString()).isEqualTo("ENDED");
        assertThat(balance()).isEqualTo(effect.get("balanceAfter"));
        assertCredit(credit);
    }

    /** "Libérer" is refused, and says so before: every installment of the item is owed again. */
    private void assertNothingToEnd(JsonNode review) {
        JsonNode before = balance();
        JsonNode effect = releaseEffect(review);
        assertThat(effect.get("blockedBy").asString("")).isEqualTo("feeReview.decided");
        assertThat(effect.get("balanceAfter")).isEqualTo(before);
        assertProblem(decide(review, "END"), HttpStatus.CONFLICT, "feeReview.decided");
        assertThat(balance()).isEqualTo(before);
        // it can still be put away
        ok(decide(review, "KEEP"));
    }

    private JsonNode balance() {
        return school.account(OWNER_A).get("balance");
    }

    private void assertCredit(String credit) {
        assertThat(balance().get("credit").asString()).isEqualTo(credit);
    }

    private long canteenMonths() {
        return school.count(
                "SELECT count(*) FROM installment i JOIN fee f ON f.id = i.fee_id WHERE i.student_id = ?"
                        + " AND f.kind = 'SERVICE' AND i.status = 'ACTIVE'",
                school.child2);
    }

    /** Months of child 1 at this price. */
    private long tuition(String amount) {
        return school.count(
                "SELECT count(*) FROM installment i JOIN fee f ON f.id = i.fee_id WHERE i.student_id = ?"
                        + " AND f.kind = 'TUITION' AND i.status = 'ACTIVE' AND i.amount = ?::numeric",
                school.child1,
                amount);
    }
}
