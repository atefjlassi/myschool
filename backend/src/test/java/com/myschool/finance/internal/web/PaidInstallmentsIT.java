package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.DAY;
import static com.myschool.testsupport.PaymentSchool.account;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.line;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.PaymentSchool.transfer;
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
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-105 part C: what F-103 and F-104 do with installments already paid or covered (AC-28..AC-35), and the balances. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class PaidInstallmentsIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    /** The four actions of AC-30, with what a release gives back when the whole year is paid. */
    enum Leaving {
        /** Tuition from October: 9 x 280. */
        ARCHIVE("PAID_AFTER_DEPARTURE", 9, "2520.000"),
        CHANGE_ESTABLISHMENT("PAID_AFTER_DEPARTURE", 9, "2520.000"),
        /** 200 instead of 280 from October. */
        CHANGE_LEVEL("PAID_AFTER_LEVEL_CHANGE", 9, "720.000"),
        /** Canteen from November: 8 x 90. */
        END_SUBSCRIPTION("PAID_AFTER_SUBSCRIPTION_END", 8, "720.000");

        private final String review;
        private final int installments;
        private final String credit;

        Leaving(String review, int installments, String credit) {
            this.review = review;
            this.installments = installments;
            this.credit = credit;
        }
    }

    // ------------------------------------------------------------------------------------- keep, release, later

    // AC-30: "later" is the default: nothing moves, an item waits; decided later, it gives what "release" gives
    @ParameterizedTest
    @EnumSource(Leaving.class)
    void later_thenReleased(Leaving action) {
        payTheYear();
        JsonNode effect = effect(action, null, OWNER_A);
        assertThat(effect.get("paidInstallments")).hasSize(action.installments);
        assertThat(effect.get("paidKept").asInt()).isEqualTo(action.installments);
        assertThat(effect.get("paidInstallments").get(0).get("label").asString())
                .isEqualTo("PAID");
        assertThat(effect.get("balanceAfter")).isEqualTo(effect.get("balanceBefore"));

        ok(act(action, null, OWNER_A));

        assertBalance(effect.get("balanceAfter"));
        JsonNode item = onlyReview();
        assertThat(item.get("type").asString()).isEqualTo(action.review);
        assertThat(item.get("status").asString()).isEqualTo("OPEN");
        assertThat(item.get("installments")).hasSize(action.installments);
        assertThat(item.get("createdBy").get("displayName").asString()).isEqualTo("Owner A");
        assertThat(item.get("movedAway").asBoolean()).isEqualTo(action == Leaving.CHANGE_ESTABLISHMENT);

        JsonNode release = ok(school.effect(releaseEffect(item), OWNER_A));
        assertThat(release.get("balanceBefore")).isEqualTo(balance());
        ok(decide(item, "END", OWNER_A));
        assertBalance(release.get("balanceAfter"));
        assertThat(balance().get("credit").asString()).isEqualTo(action.credit);
        assertThat(ok(school.effect(releaseEffect(item), OWNER_A))
                        .get("blockedBy")
                        .asString())
                .isEqualTo("feeReview.decided");
        assertProblem(decide(item, "END", OWNER_A), HttpStatus.CONFLICT, "resource.conflict");
        assertSums();
    }

    // AC-30: "release" at once: credit; the item is written, already decided, with who and when
    @ParameterizedTest
    @EnumSource(Leaving.class)
    void release_atOnce(Leaving action) {
        payTheYear();
        JsonNode effect = effect(action, "RELEASE", OWNER_A);
        assertThat(effect.get("paidInstallments")).hasSize(action.installments);
        assertThat(effect.get("paidKept").asInt()).isZero();
        assertThat(effect.get("balanceAfter").get("credit").asString()).isEqualTo(action.credit);

        ok(act(action, "RELEASE", OWNER_A));

        assertBalance(effect.get("balanceAfter"));
        assertThat(reviews()).isEmpty();
        assertThat(decided(action.review, "ENDED")).isEqualTo(1);
        assertThat(fixture.auditRows("feeReview.decided"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("target_type", "STUDENT")
                        .containsEntry("reason", "END")
                        .containsEntry("outcome", "ok"));
        assertSums();
    }

    // AC-30: "keep": nothing moves, nothing waits
    @ParameterizedTest
    @EnumSource(Leaving.class)
    void keep_nothingMoves(Leaving action) {
        payTheYear();
        JsonNode before = balance();
        assertThat(effect(action, "KEEP", OWNER_A).get("balanceAfter")).isEqualTo(before);

        ok(act(action, "KEEP", OWNER_A));

        assertThat(balance()).isEqualTo(before);
        assertThat(reviews()).isEmpty();
        assertThat(decided(action.review, "KEPT")).isEqualTo(1);
        assertSums();
    }

    // AC-31: a SECRETARY does the action, never the choice; the DIRECTOR has it
    @ParameterizedTest
    @CsvSource({"ARCHIVE", "CHANGE_LEVEL", "END_SUBSCRIPTION"})
    void choice_byRole(Leaving action) {
        payTheYear();
        for (String choice : List.of("KEEP", "RELEASE")) {
            assertProblem(act(action, choice, SECRETARY_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
            assertProblem(
                    school.api.post(effectsUri(student(action)), effectBody(action, choice), SECRETARY_A1, ORG_A),
                    HttpStatus.FORBIDDEN,
                    "auth.forbidden");
        }
        assertProblem(act(action, "LATER", ACCOUNTANT_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(reviews()).isEmpty();
        ok(act(action, "LATER", SECRETARY_A1));
        assertThat(onlyReview().get("createdBy").get("displayName").asString()).isEqualTo("Secretary A1");
        assertProblem(decide(onlyReview(), "END", SECRETARY_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(school.effect(releaseEffect(onlyReview()), SECRETARY_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        ok(decide(onlyReview(), "KEEP", DIRECTOR_A1));
        assertThat(reviews()).isEmpty();
    }

    // AC-31: no paid installment: no choice, no item
    @Test
    void nothingPaid_noItem() {
        JsonNode effect = effect(Leaving.ARCHIVE, "RELEASE", OWNER_A);
        assertThat(effect.get("paidInstallments")).isEmpty();
        ok(act(Leaving.ARCHIVE, "RELEASE", OWNER_A));
        assertBalance(effect.get("balanceAfter"));
        assertThat(school.count("SELECT count(*) FROM fee_review WHERE type LIKE 'PAID%'"))
                .isZero();
    }

    // ------------------------------------------------------------------------------------- a later school year

    // AC-31: next year is already paid: the action is accepted, the enrollment goes, the paid installments stay
    // readable; what was not paid goes
    @ParameterizedTest
    @CsvSource({"ARCHIVE,", "ARCHIVE,RELEASE", "CHANGE_ESTABLISHMENT,", "CHANGE_ESTABLISHMENT,RELEASE"})
    void laterYearPaid_actionAccepted(Leaving action, String choice) {
        UUID next = nextYear();
        // this year of both, and 400 of the next one: registration 150, September 250 of 280
        school.paid(List.of(cash("6830.000")));
        JsonNode effect = effect(action, choice, OWNER_A);
        assertThat(elements(effect.get("paidInstallments")).stream()
                        .filter(item -> item.get("academicYearId").asString().equals(next.toString())))
                .hasSize(2);

        ok(act(action, choice, OWNER_A));

        assertBalance(effect.get("balanceAfter"));
        assertThat(school.count("SELECT count(*) FROM enrollment WHERE academic_year_id = ?", next))
                .isZero();
        JsonNode fees = school.get(ApiCalls.year(ESTABLISHMENT_A1, next) + "/student-fees/" + school.child1, OWNER_A);
        assertThat(fees.get("state").asString()).isEqualTo("ENDED");
        assertThat(school.count(
                        "SELECT count(*) FROM installment WHERE academic_year_id = ? AND status = 'ACTIVE'", next))
                .isEqualTo(choice == null ? 2 : 0);
        if (choice == null) {
            assertThat(fees.get("installments")).hasSize(2);
            assertThat(fees.get("paid").asString()).isEqualTo("400.000");
            assertThat(fees.get("left").asString()).isEqualTo("30.000");
            assertThat(reviews()).hasSize(2);
            JsonNode later = reviews().stream()
                    .filter(item -> item.get("academicYearId").asString().equals(next.toString()))
                    .findFirst()
                    .orElseThrow();
            JsonNode release = ok(school.effect(releaseEffect(later), OWNER_A));
            ok(decide(later, "END", OWNER_A));
            assertBalance(release.get("balanceAfter"));
            assertThat(balance().get("credit").asString()).isEqualTo("400.000");
        } else {
            assertThat(balance().get("credit").asString()).isEqualTo("2920.000");
        }
        assertSums();
    }

    // AC-31: back in that year: the fees run again, and nothing waits any more
    @Test
    void laterYearPaid_enrolledAgain() {
        UUID next = nextYear();
        school.paid(List.of(cash("6830.000")));
        ok(act(Leaving.ARCHIVE, "LATER", OWNER_A));
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/restore",
                Map.of("version", version(school.child1)),
                OWNER_A,
                ORG_A));
        school.enroll(school.child1, next, levelOf(next));

        JsonNode fees = school.get(ApiCalls.year(ESTABLISHMENT_A1, next) + "/student-fees/" + school.child1, OWNER_A);
        assertThat(fees.get("state").asString()).isEqualTo("CHARGED");
        assertThat(fees.get("total").asString()).isEqualTo("2950.000");
        assertThat(fees.get("paid").asString()).isEqualTo("400.000");
        assertThat(reviews().stream()
                        .filter(item -> item.get("academicYearId").asString().equals(next.toString())))
                .isEmpty();
        assertSums();
    }

    // ------------------------------------------------------------------------------------- moved on the day of arrival

    // AC-30, AC-31: enrolled and moved the same day: the enrollment never was, only what is paid stays
    @ParameterizedTest
    @CsvSource({"true,KEEP", "true,RELEASE", "true,LATER", "false,KEEP", "false,RELEASE", "false,LATER"})
    void move_enrolledToday_previewEqualsAction(boolean paid, String choice) {
        UUID child = school.child(school.family, "00133", "Amine", "أمين");
        school.enroll(child, school.year, school.level);
        // one month only, begun: a departure would leave it as it is
        school.subscribe(java.time.YearMonth.of(2026, 9), child);
        if (paid) {
            String registration =
                    school.installment(child, "REGISTRATION", "ONCE").toString();
            String october = school.installment(child, "TUITION", "2026-10").toString();
            String left = activeTotal("SELECT amount::text FROM installment WHERE id = ?::uuid", october);
            ok(school.record(
                    school.request(
                            school.family,
                            List.of(cash("250.000")),
                            List.of(line(registration, "150.000", "150.000"), line(october, "100.000", left))),
                    OWNER_A));
        }

        assertMoveIsItsPreview(child, choice);

        assertThat(school.count("SELECT count(*) FROM enrollment WHERE student_id = ?", child))
                .isZero();
        assertThat(balance().get("credit").asString())
                .isEqualTo(paid && choice.equals("RELEASE") ? "250.000" : "0.000");
    }

    // the level was changed today: the placement of before ends yesterday
    @ParameterizedTest
    @ValueSource(strings = {"KEEP", "RELEASE", "LATER"})
    void move_levelChangedToday_previewEqualsAction(String choice) {
        payTheYear();
        ok(act(Leaving.CHANGE_LEVEL, "KEEP", OWNER_A));

        assertMoveIsItsPreview(school.child1, choice);
    }

    private void assertMoveIsItsPreview(UUID child, String choice) {
        long subscriptions = school.count("SELECT count(*) FROM subscription WHERE to_month IS NULL");
        JsonNode effect = effectOf(
                child,
                Map.of(
                        "action",
                        "CHANGE_ESTABLISHMENT",
                        "establishmentId",
                        ESTABLISHMENT_A2,
                        "paidInstallmentsChoice",
                        choice),
                OWNER_A);
        assertThat(effect.get("balanceBefore")).isEqualTo(balance());

        ok(school.api.post(
                StudentCalls.student(child) + "/change-establishment",
                Map.of(
                        "version",
                        version(child),
                        "establishmentId",
                        ESTABLISHMENT_A2,
                        "paidInstallmentsChoice",
                        choice),
                OWNER_A,
                ORG_A));

        assertBalance(effect.get("balanceAfter"));
        String total = activeTotal(
                "SELECT COALESCE(sum(amount), 0)::numeric(12,3)::text FROM installment"
                        + " WHERE student_id = ? AND status = 'ACTIVE'",
                child);
        assertThat(effect.get("totalAfter").asString()).isEqualTo(total);
        assertThat(effect.get("staysDue").asString()).isEqualTo(total);
        assertThat(new BigDecimal(effect.get("totalBefore").asString())
                        .subtract(new BigDecimal(effect.get("cancelled").asString())))
                .isEqualByComparingTo(total);
        assertThat(subscriptions - school.count("SELECT count(*) FROM subscription WHERE to_month IS NULL"))
                .isEqualTo(effect.get("subscriptionsEnded").asLong());
        long waiting = reviews().stream()
                .filter(item -> item.get("student").get("id").asString().equals(child.toString()))
                .mapToLong(item -> item.get("installments").size())
                .sum();
        assertThat(waiting)
                .isEqualTo(choice.equals("LATER") ? effect.get("paidKept").asLong() : 0);
        assertSums();
    }

    private String activeTotal(String sql, Object id) {
        return fixture.asOwner(
                () -> fixture.owner().sql(sql).param(id).query(String.class).single());
    }

    // ------------------------------------------------------------------------------------- which money leaves

    // "Release … below what is paid": cheques with the latest date first, then transfers, then cash
    @Test
    void correction_belowPaid_orderOfTheMeans() {
        String october = october();
        JsonNode payment = ok(school.record(
                school.request(
                        school.family,
                        List.of(
                                cash("50.000"),
                                transfer("60.000", "V", "2026-09-20"),
                                cheque("70.000", "1", "2026-10-05"),
                                cheque("80.000", "2", "2026-12-05")),
                        List.of(line(october, "260.000", "280.000"))),
                OWNER_A));

        // 260 -> 100: all of the last cheque, all of the first one, 10 of the transfer
        JsonNode effect = effectOf(school.child1, correct(october, "100.000"), OWNER_A);
        assertThat(effect.get("creditToOtherFamily").isNull()).isTrue();
        JsonNode row = ok(correction(october, "100.000", OWNER_A));

        assertBalance(effect.get("balanceAfter"));
        assertThat(row.get("paid").asString()).isEqualTo("100.000");
        assertThat(row.get("covered").asString()).isEqualTo("0.000");
        assertThat(row.get("left").asString()).isEqualTo("0.000");
        assertThat(row.get("label").asString()).isEqualTo("PAID");
        JsonNode seen = school.payment(payment);
        assertThat(elements(seen.get("means")).stream()
                        .map(means -> means.get("credit").asString()))
                .containsExactly("0.000", "10.000", "70.000", "80.000");
        assertThat(seen.get("means").get(1).get("lines").get(0).get("amount").asString())
                .isEqualTo("50.000");
        JsonNode released = seen.get("history").get(0);
        assertThat(released.get("type").asString()).isEqualTo("INSTALLMENT_RELEASED");
        assertThat(released.get("amount").asString()).isEqualTo("160.000");
        assertThat(released.get("by").get("displayName").asString()).isEqualTo("Owner A");
        assertThat(seen.get("version").asLong())
                .isGreaterThan(payment.get("version").asLong());
        // the cheque that lost its installment is rejected, then put back: it pays nothing again
        ok(school.status(payment, 3, "reject", DAY, OWNER_A));
        ok(school.status(payment, 3, "put-back", null, OWNER_A));
        assertThat(school.payment(payment).get("means").get(3).get("credit").asString())
                .isEqualTo("80.000");
        assertSums();
    }

    // AC-33: above what is paid, the rest is due; to zero, everything is credit
    @Test
    void correction_abovePaid_thenToZero() {
        String october = october();
        ok(school.record(
                school.request(school.family, List.of(cash("280.000")), List.of(line(october, "280.000", "280.000"))),
                OWNER_A));

        JsonNode higher = ok(correction(october, "300.000", DIRECTOR_A1));
        assertThat(higher.get("left").asString()).isEqualTo("20.000");
        assertThat(higher.get("label").asString()).isEqualTo("PARTIAL");
        assertThat(higher.get("allowedActions").get(0).asString()).isEqualTo("CORRECT");

        JsonNode zero = ok(correction(october, "0.000", DIRECTOR_A1));
        assertThat(zero.get("label").isNull()).isTrue();
        assertThat(balance().get("credit").asString()).isEqualTo("280.000");
        assertSums();
    }

    // Credit used on an installment that is released is credit again; the use can still be undone for its rest
    @Test
    void release_ofUsedCredit() {
        JsonNode payment =
                ok(school.record(school.request(school.family, List.of(cash("300.000")), List.of()), OWNER_A));
        String october = october();
        ok(school.useCredit(UUID.randomUUID(), List.of(line(october, "280.000", "280.000")), OWNER_A));

        ok(correction(october, "200.000", OWNER_A));

        assertThat(balance().get("credit").asString()).isEqualTo("100.000");
        JsonNode seen = school.payment(payment);
        JsonNode use = seen.get("means").get(0).get("creditUses").get(0);
        assertThat(use.get("lines").get(0).get("amount").asString()).isEqualTo("200.000");
        assertThat(elements(seen.get("history")).stream()
                        .filter(item -> item.get("type").asString().equals("CREDIT_USED"))
                        .map(item -> item.get("amount").asString()))
                .containsExactly("280.000");
        assertThat(school.undoUse(use.get("id").asString(), OWNER_A)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(balance().get("credit").asString()).isEqualTo("300.000");
        assertSums();
    }

    // AC-35: the credit of a release goes to the family that paid, not to the family of today
    @Test
    void release_afterChangeOfFamily_creditToTheOneThatPaid() {
        payTheYear();
        UUID other = school.family();
        UUID cousin = school.child(other, "00400", "Omar", "عمر");
        assertThat(cousin).isNotNull();
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/move-family",
                Map.of("version", version(school.child1), "targetFamilyId", other),
                OWNER_A,
                ORG_A));
        assertThat(effect(Leaving.ARCHIVE, "KEEP", OWNER_A)
                        .get("creditToOtherFamily")
                        .isNull())
                .isTrue();
        JsonNode effect = effect(Leaving.ARCHIVE, "RELEASE", OWNER_A);
        assertThat(effect.get("creditToOtherFamily").asString()).isEqualTo("2520.000");

        ok(act(Leaving.ARCHIVE, "RELEASE", OWNER_A));

        JsonNode theirs = school.get(account(ESTABLISHMENT_A1, other), OWNER_A).get("balance");
        assertThat(theirs).isEqualTo(effect.get("balanceAfter"));
        assertThat(theirs.get("credit").asString()).isEqualTo("0.000");
        assertThat(balance().get("credit").asString()).isEqualTo("2520.000");
        assertSums();
    }

    // AC-35: the same when the decision comes later
    @Test
    void releaseLater_afterChangeOfFamily_effectSaysTheCreditOfTheOther() {
        payTheYear();
        ok(act(Leaving.ARCHIVE, "LATER", OWNER_A));
        UUID other = school.family();
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/move-family",
                Map.of("version", version(school.child1), "targetFamilyId", other),
                OWNER_A,
                ORG_A));

        JsonNode effect = ok(school.effect(releaseEffect(onlyReview()), OWNER_A));

        assertThat(effect.get("creditToOtherFamily").asString()).isEqualTo("2520.000");
        assertThat(effect.get("balanceAfter").get("credit").asString()).isEqualTo("0.000");
        ok(decide(onlyReview(), "END", OWNER_A));
        assertThat(balance().get("credit").asString()).isEqualTo("2520.000");
    }

    // A waiting item whose cheque is rejected: due again, still waiting; it can still be cancelled
    @Test
    void waitingItem_chequeRejected_canStillBeCancelled() {
        JsonNode payment = school.paid(List.of(cash("832.000"), cheque("5598.000", "9", "2026-10-05")));
        ok(act(Leaving.ARCHIVE, null, SECRETARY_A1));

        ok(school.status(payment, 1, "reject", DAY, OWNER_A));

        JsonNode item = onlyReview();
        assertThat(item.get("installments")).hasSize(9);
        assertThat(item.get("installments").get(0).get("left").asString()).isEqualTo("280.000");
        JsonNode release = ok(school.effect(releaseEffect(item), OWNER_A));
        ok(decide(item, "END", OWNER_A));
        assertBalance(release.get("balanceAfter"));
        assertThat(balance().get("credit").asString()).isEqualTo("0.000");
        assertThat(balance().get("left").asString()).isEqualTo("3078.000");
        // put back: the installments of the student who left are gone: that part is credit
        ok(school.status(payment, 1, "put-back", null, OWNER_A));
        assertThat(balance().get("credit").asString()).isEqualTo("2520.000");
        assertSums();
    }

    // ------------------------------------------------------------------------------------- the other rows of the table

    // AC-29: a later first month: paid months stay, the effect gives their number
    @Test
    void firstMonth_paidMonthsStay() {
        payTheYear();
        Map<String, Object> request = Map.of("action", "FIRST_MONTH", "fromMonth", "2026-11");
        JsonNode effect = effectOf(school.child1, request, DIRECTOR_A1);
        assertThat(effect.get("paidKept").asInt()).isEqualTo(2);
        JsonNode fees = fees(school.child1, OWNER_A);

        JsonNode after = ok(school.api.put(
                feesUri(school.child1) + "/first-month",
                Map.of("version", fees.get("version").asLong(), "month", "2026-11"),
                DIRECTOR_A1,
                ORG_A));

        assertThat(after.get("total")).isEqualTo(fees.get("total"));
        assertBalance(effect.get("balanceAfter"));
        // without any payment, those months go
        JsonNode other = fees(school.child2, OWNER_A);
        assertThat(other.get("paid").asString()).isEqualTo("3480.000");
    }

    // AC-34 and F-104 AC-21: only a live amount refuses; a subscription made by mistake still says "paid"
    @Test
    void mistakes_refusedByALiveAmount() {
        payTheYear();
        assertThat(effectOf(school.child1, Map.of("action", "CANCEL_ENROLLMENT"), OWNER_A)
                        .get("blockedBy")
                        .asString())
                .isEqualTo("enrollment.inUse");
        JsonNode item = fees(school.child2, OWNER_A).get("subscriptions").get(0);
        assertProblem(
                school.api.delete(subscription(item) + "?version=" + item.get("version"), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "installment.paid");
    }

    // AC-16, AC-17 and F-104 AC-42: what is paid, covered and left, in the scope of the caller
    @Test
    void balances_inTheFees() {
        ok(school.record(school.request(PaymentSchool.exampleMeans()), SECRETARY_A1));
        clock.set(PaymentSchool.OPENING);
        UUID yearA2 = school.year(ESTABLISHMENT_A2, 2026);
        UUID levelA2 =
                new EnrollmentTestData(fixture).level(ORG_A, ESTABLISHMENT_A2, yearA2, CatalogIds.PREPARATORY_7, "7B");
        school.plan(ESTABLISHMENT_A2, yearA2, levelA2);
        school.activate(ESTABLISHMENT_A2, yearA2);
        UUID ines = school.child(
                school.family,
                ESTABLISHMENT_A2,
                "00188",
                new com.myschool.student.PersonNames("Ben Salah", "Ines", null, null));
        school.enroll(ines, yearA2, levelA2);
        clock.set(DAY);

        JsonNode fees = fees(school.child1, ACCOUNTANT_A1);
        assertThat(List.of("total", "paid", "covered", "left", "familyCredit").stream()
                        .map(field -> fees.get(field).asString()))
                .containsExactly("2950.000", "498.000", "638.000", "1814.000", "0.000");
        assertThat(fees.get("familyId").asString()).isEqualTo(school.family.toString());
        Function<String, JsonNode> month = key -> elements(fees.get("installments")).stream()
                .filter(item -> item.get("periodKey").asString().equals(key))
                .findFirst()
                .orElseThrow();
        assertThat(month.apply("2026-10").get("label").asString()).isEqualTo("COVERED_BY_CHEQUE");
        assertThat(month.apply("2026-10").get("paid").asString()).isEqualTo("68.000");
        assertThat(month.apply("2026-10").get("coveredBy").get(0).asString()).isEqualTo("CHEQUE");
        assertThat(month.apply("2026-12").get("label").asString()).isEqualTo("PARTIAL");
        assertThat(month.apply("2027-01").get("label").asString()).isEqualTo("UPCOMING");

        String uri = StudentCalls.family(school.family) + "/fees";
        JsonNode all = school.get(uri, OWNER_A);
        assertThat(elements(all.get("balances")).stream()
                        .map(item -> item.get("establishment").get("id").asString() + " "
                                + item.get("left").asString()))
                .containsExactly(ESTABLISHMENT_A1 + " 4208.000", ESTABLISHMENT_A2 + " 2950.000");
        JsonNode mine = school.get(uri, SECRETARY_A1);
        assertThat(mine.get("balances")).hasSize(1);
        assertThat(mine.get("balances").get(0).get("covered").asString()).isEqualTo("1322.000");
        assertThat(mine.get("balances").toString()).doesNotContain(ESTABLISHMENT_A2.toString());
        assertThat(elements(mine.get("children")).stream()
                        .filter(child -> child.get("inScope").asBoolean())
                        .map(child -> child.get("left").asString()))
                .containsExactly("1814.000", "2394.000");
    }

    // AC-58, AC-2: another school or organization decides nothing; the former school does, on what it received
    @Test
    void scope_reviewsAndEffects() {
        payTheYear();
        ok(act(Leaving.CHANGE_ESTABLISHMENT, null, OWNER_A));
        JsonNode item = reviews(DIRECTOR_A1).getFirst();
        for (Object[] who : List.of(
                new Object[] {ESTABLISHMENT_A2, OWNER_A, ORG_A}, new Object[] {ESTABLISHMENT_B1, OWNER_B, ORG_B})) {
            assertProblem(
                    school.api.post(
                            ApiCalls.establishment((UUID) who[0]) + "/payment-effects",
                            releaseEffect(item),
                            (TestUser) who[1],
                            (UUID) who[2]),
                    HttpStatus.NOT_FOUND,
                    "feeReview.notFound");
        }
        assertThat(fees(school.child1, SECRETARY_A1).get("paid").asString()).isEqualTo("2950.000");
        ok(decide(item, "END", DIRECTOR_A1));
        // the credit stays in the school that received the money (AC-32)
        assertThat(balance().get("credit").asString()).isEqualTo("2520.000");
        assertThat(school.get(account(ESTABLISHMENT_A2, school.family), OWNER_A)
                        .get("balance")
                        .get("credit")
                        .asString())
                .isEqualTo("0.000");
    }

    @ParameterizedTest
    @ValueSource(strings = {"KEEP", "RELEASE"})
    void corrected_leftAloneFirst(String choice) {
        String october = october();
        ok(correction(october, "250.000", OWNER_A));
        payTheYear();

        JsonNode effect = effect(Leaving.CHANGE_LEVEL, choice, OWNER_A);

        assertThat(effect.get("correctedKept").asInt()).isEqualTo(1);
        assertThat(effect.get("paidInstallments")).hasSize(8);
        ok(act(Leaving.CHANGE_LEVEL, choice, OWNER_A));
        assertThat(school.amount("SELECT amount FROM installment WHERE id = ?::uuid", october))
                .isEqualByComparingTo("250.000");
        assertBalance(effect.get("balanceAfter"));
    }

    // ---------------------------------------------------------------------------------- helpers

    /** One payment shared over both children: everything of the year. */
    private void payTheYear() {
        school.paid(List.of(cash("7000.000")));
        BigDecimal credit = new BigDecimal(balance().get("credit").asString());
        // no credit left: what comes back is easy to read
        ok(school.refund(school.refundRequest(credit.toPlainString(), "CASH"), OWNER_A));
    }

    /** 2027-2028, open and priced, with child 1 enrolled. */
    private UUID nextYear() {
        clock.set(PaymentSchool.OPENING);
        UUID next = school.year(ESTABLISHMENT_A1, 2027);
        UUID level = new EnrollmentTestData(fixture).level(ORG_A, ESTABLISHMENT_A1, next, CatalogIds.PRIMARY_1, "1B");
        ok(school.api.post(PaymentSchool.planUri(ESTABLISHMENT_A1, next), Map.of(), OWNER_A, ORG_A));
        school.price(ESTABLISHMENT_A1, next, level, "REGISTRATION", "150.000");
        school.price(ESTABLISHMENT_A1, next, level, "TUITION", "280.000");
        school.activate(ESTABLISHMENT_A1, next);
        clock.set(DAY);
        school.enroll(school.child1, next, level);
        return next;
    }

    private UUID levelOf(UUID year) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id FROM offered_level WHERE academic_year_id = ? LIMIT 1")
                .param(year)
                .query(UUID.class)
                .single());
    }

    private UUID student(Leaving action) {
        return action == Leaving.END_SUBSCRIPTION ? school.child2 : school.child1;
    }

    private MvcTestResult act(Leaving action, String choice, TestUser user) {
        Map<String, Object> body = new HashMap<>();
        body.put("paidInstallmentsChoice", choice);
        if (choice == null) {
            body.remove("paidInstallmentsChoice");
        }
        UUID student = student(action);
        return switch (action) {
            case ARCHIVE -> {
                body.putAll(Map.of("version", version(student), "archivedOn", DAY, "reason", "LEFT"));
                yield school.api.post(StudentCalls.student(student) + "/archive", body, user, ORG_A);
            }
            case CHANGE_ESTABLISHMENT -> {
                body.putAll(Map.of("version", version(student), "establishmentId", ESTABLISHMENT_A2));
                yield school.api.post(StudentCalls.student(student) + "/change-establishment", body, user, ORG_A);
            }
            case CHANGE_LEVEL -> {
                JsonNode enrollment = school.get(EnrollmentTestData.enrollments(student), OWNER_A)
                        .get("content")
                        .get(0);
                body.putAll(Map.of("version", enrollment.get("version").asLong(), "offeredLevelId", school.level2));
                yield school.api.post(
                        EnrollmentTestData.placements(
                                student, UUID.fromString(enrollment.get("id").asString())),
                        body,
                        user,
                        ORG_A);
            }
            case END_SUBSCRIPTION -> {
                JsonNode item = fees(student, OWNER_A).get("subscriptions").get(0);
                body.putAll(Map.of("version", item.get("version").asLong(), "lastMonth", "2026-10"));
                yield school.api.post(subscription(item) + "/end", body, user, ORG_A);
            }
        };
    }

    private Map<String, Object> effectBody(Leaving action, String choice) {
        Map<String, Object> body = new HashMap<>();
        body.put("action", action.name());
        body.put("paidInstallmentsChoice", choice);
        switch (action) {
            case ARCHIVE -> body.put("date", DAY);
            case CHANGE_ESTABLISHMENT -> body.put("establishmentId", ESTABLISHMENT_A2);
            case CHANGE_LEVEL -> body.put("offeredLevelId", school.level2);
            case END_SUBSCRIPTION -> {
                body.put(
                        "subscriptionId",
                        fees(school.child2, OWNER_A)
                                .get("subscriptions")
                                .get(0)
                                .get("id")
                                .asString());
                body.put("toMonth", "2026-10");
            }
        }
        return body;
    }

    private JsonNode effect(Leaving action, String choice, TestUser user) {
        return effectOf(student(action), effectBody(action, choice), user);
    }

    private JsonNode effectOf(UUID student, Map<String, Object> body, TestUser user) {
        return ok(school.api.post(effectsUri(student), body, user, ORG_A));
    }

    private String effectsUri(UUID student) {
        return feesUri(student) + "/effects";
    }

    private String feesUri(UUID student) {
        return ApiCalls.year(ESTABLISHMENT_A1, school.year) + "/student-fees/" + student;
    }

    private JsonNode fees(UUID student, TestUser user) {
        return school.get(feesUri(student), user);
    }

    private static String subscription(JsonNode item) {
        return ApiCalls.establishment(ESTABLISHMENT_A1) + "/subscriptions/"
                + item.get("id").asString();
    }

    private String october() {
        return school.installment(school.child1, "TUITION", "2026-10").toString();
    }

    private static Map<String, Object> correct(String installment, String amount) {
        return Map.of("action", "CORRECT", "installmentId", installment, "amount", amount);
    }

    private MvcTestResult correction(String installment, String amount, TestUser user) {
        long version = school.count("SELECT version FROM installment WHERE id = ?::uuid", installment);
        return school.api.post(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/installments/" + installment + "/corrections",
                Map.of("version", version, "amount", amount, "reason", "Test"),
                user,
                ORG_A);
    }

    private long version(UUID student) {
        return school.get(StudentCalls.student(student), OWNER_A).get("version").asLong();
    }

    private JsonNode balance() {
        return school.account(OWNER_A).get("balance");
    }

    private void assertBalance(JsonNode expected) {
        assertThat(balance()).isEqualTo(expected);
    }

    private List<JsonNode> reviews() {
        return reviews(OWNER_A);
    }

    private List<JsonNode> reviews(TestUser user) {
        return elements(school.get("/api/v1/fee-reviews", user).get("content")).stream()
                .filter(item -> item.get("type").asString().startsWith("PAID_"))
                .toList();
    }

    private JsonNode onlyReview() {
        assertThat(reviews()).hasSize(1);
        return reviews().getFirst();
    }

    private long decided(String type, String status) {
        return school.count(
                "SELECT count(*) FROM fee_review WHERE type = ? AND status = ? AND decided_by = ? AND decided_at IS NOT"
                        + " NULL",
                type,
                status,
                OWNER_A.id());
    }

    private static Map<String, Object> releaseEffect(JsonNode review) {
        return Map.of(
                "action", "RELEASE_REVIEW", "feeReviewId", review.get("id").asString());
    }

    private MvcTestResult decide(JsonNode review, String decision, TestUser user) {
        return school.api.put(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/fee-reviews/"
                        + review.get("id").asString() + "/decision",
                Map.of("version", review.get("version").asLong(), "decision", decision),
                user,
                ORG_A);
    }

    private void assertSums() {
        assertThat(school.count("SELECT count(*) FROM installment i WHERE (SELECT COALESCE(sum(a.amount), 0) FROM"
                        + " payment_allocation a WHERE a.installment_id = i.id AND a.released_at IS NULL)"
                        + " > CASE WHEN i.status = 'ACTIVE' THEN i.amount ELSE 0 END"))
                .isZero();
        assertThat(school.count("SELECT count(*) FROM payment_means m WHERE (SELECT COALESCE(sum(a.amount), 0) FROM"
                        + " payment_allocation a WHERE a.payment_means_id = m.id AND a.released_at IS NULL)"
                        + " + (SELECT COALESCE(sum(l.amount), 0) FROM refund_line l JOIN refund r ON r.id = l.refund_id"
                        + " WHERE l.payment_means_id = m.id AND r.cancelled_at IS NULL)"
                        + " > CASE WHEN m.status IN ('REJECTED', 'RETURNED') THEN 0 ELSE m.amount END"))
                .isZero();
    }
}
