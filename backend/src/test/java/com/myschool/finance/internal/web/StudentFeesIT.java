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
import java.time.Duration;
import java.time.Instant;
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

/** F-104 part B: activation, fees that follow the enrollment, changes of an active plan, access, isolation. */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentFeesIT {

    private static final YearMonth FIRST = YearMonth.from(YEAR_START);
    private static final YearMonth THIS_MONTH = YearMonth.from(TODAY);
    private static final YearMonth NEXT = THIS_MONTH.plusMonths(1);
    private static final YearMonth LAST = YearMonth.from(TODAY.plusDays(180));
    /** Months of the running year, and how many have begun. */
    private static final int MONTHS = months(FIRST, LAST);

    private static final int BEGUN = months(FIRST, THIS_MONTH);
    private static final int LATER = MONTHS - BEGUN;

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;
    private EnrollmentTestData school;
    private StudentTestData students;
    private UUID year;
    private UUID level1;
    private UUID level2;
    private UUID level3;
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
        level3 = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PREPARATORY_7, "7B");
    }

    // AC-6, AC-7, AC-25: totals before, the same totals after; brothers by the date of their file; once
    @Test
    void activate_previewThenInstallments() {
        UUID family = students.family(ORG_A);
        UUID first = enrolled(family, level1, YEAR_START);
        UUID second = enrolled(family, level2, YEAR_START);
        UUID archived = students.student(ORG_A, students.family(ORG_A), ESTABLISHMENT_A1, "X-1", "ARCHIVED");
        plan(ESTABLISHMENT_A1, year, level1, level2);

        JsonNode preview = get(planUri() + "/activation-preview", OWNER_A);
        BigDecimal toPay = money("300.000")
                .add(money("280.000").multiply(BigDecimal.valueOf(MONTHS)))
                .add(money("270.000").multiply(BigDecimal.valueOf(MONTHS)));
        assertThat(preview.get("students").asInt()).isEqualTo(2);
        assertThat(money(preview, "toPay")).isEqualByComparingTo(toPay);
        assertThat(money(preview, "discounts"))
                .isEqualByComparingTo(money("30.000").multiply(BigDecimal.valueOf(MONTHS)));
        assertThat(preview.get("canActivate").asBoolean()).isTrue();
        assertThat(count("installment")).isZero();

        JsonNode active = activate();
        assertThat(active.get("status").asString()).isEqualTo("ACTIVE");
        assertThat(active.get("activatedAt").isNull()).isFalse();
        assertThat(money(fees(first, OWNER_A), "total").add(money(fees(second, OWNER_A), "total")))
                .isEqualByComparingTo(toPay);
        JsonNode month = installment(fees(second, OWNER_A), NEXT.toString());
        assertThat(month.get("listAmount").asString()).isEqualTo("300.000");
        assertThat(month.get("amount").asString()).isEqualTo("270.000");
        assertThat(month.get("discount").get("type").asString()).isEqualTo("SIBLING");
        assertThat(month.get("discount").get("rate").asString()).isEqualTo("10");
        assertThat(count("student_fee_file")).isEqualTo(2);
        assertProblem(api.get(feesUri(archived), OWNER_A, ORG_A), HttpStatus.NOT_FOUND, "student.notFound");
        assertProblem(
                api.post(planUri() + "/activate", activation(active), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "feePlan.active");
        assertThat(fixture.auditRows("feePlan.activated")).isNotEmpty();
    }

    // AC-6: refused with the list while a level with students has no tuition price
    @Test
    void activate_priceMissing_409WithLevels() {
        enrolled(students.family(ORG_A), level3, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);

        JsonNode preview = get(planUri() + "/activation-preview", OWNER_A);
        assertThat(preview.get("canActivate").asBoolean()).isFalse();
        assertThat(preview.get("missingPrices").get(0).get("offeredLevelId").asString())
                .isEqualTo(level3.toString());

        MvcTestResult result = api.post(planUri() + "/activate", activation(get(planUri(), OWNER_A)), OWNER_A, ORG_A);
        assertProblem(result, HttpStatus.CONFLICT, "feePlan.incomplete");
        assertThat(Json.body(result).get("errors").toString()).contains("levels[" + level3 + "]", "fee.priceMissing");
        assertThat(count("installment")).isZero();
        assertThat(get(planUri(), OWNER_A).get("status").asString()).isEqualTo("DRAFT");
    }

    // AC-13: students enrolled late: listed; from the start by default, from their month, or one by one
    @Test
    void activate_lateStudents_choices() {
        UUID early = enrolled(students.family(ORG_A), level1, YEAR_START);
        UUID late = enrolled(students.family(ORG_A), level1, TODAY);
        UUID chosen = enrolled(students.family(ORG_A), level1, TODAY);
        plan(ESTABLISHMENT_A1, year, level1, level2);

        JsonNode preview = get(planUri() + "/activation-preview", OWNER_A);
        assertThat(elements(preview.get("lateStudents")))
                .extracting(n -> n.get("student").get("id").asString())
                .containsExactlyInAnyOrder(late.toString(), chosen.toString());
        Map<String, Object> body = activation(get(planUri(), OWNER_A));
        body.put("lateStudents", "ENROLLMENT_MONTH");
        body.put("firstMonths", List.of(Map.of("studentId", chosen, "month", NEXT.toString())));
        ok(api.post(planUri() + "/activate", body, OWNER_A, ORG_A));

        assertThat(monthsCharged(early)).isEqualTo(MONTHS);
        assertThat(monthsCharged(late)).isEqualTo(LATER + 1);
        assertThat(monthsCharged(chosen)).isEqualTo(LATER);
    }

    // AC-12, AC-15: registration and "add to class" charge at once; nothing while the plan is a draft
    @Test
    void enroll_activePlan_chargedInTheSameTransaction() {
        UUID classA = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level1, "1B1", null);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        UUID before = register(level1, SECRETARY_A1);
        assertThat(fees(before, SECRETARY_A1).get("state").asString()).isEqualTo("PLAN_NOT_ACTIVE");
        activate();

        UUID registered = register(level1, SECRETARY_A1);
        JsonNode seen = fees(registered, SECRETARY_A1);
        assertThat(seen.get("state").asString()).isEqualTo("CHARGED");
        assertThat(seen.get("canManage").asBoolean()).isFalse();
        assertThat(monthsCharged(registered)).isEqualTo(LATER + 1);
        assertThat(installment(seen, "ONCE").get("amount").asString()).isEqualTo("150.000");

        List<UUID> added = List.of(student(students.family(ORG_A)), student(students.family(ORG_A)));
        ok(api.post(
                EnrollmentTestData.classStudents(ESTABLISHMENT_A1, year, classA),
                Map.of("studentIds", added),
                SECRETARY_A1,
                ORG_A));
        assertThat(added).allSatisfy(id -> assertThat(monthsCharged(id)).isEqualTo(LATER + 1));

        UUID unpriced = register(level3, SECRETARY_A1);
        assertThat(fees(unpriced, SECRETARY_A1).get("state").asString()).isEqualTo("PRICE_MISSING");
        assertThat(monthsCharged(unpriced)).isZero();
        // the price arrives: their fees are created
        ok(replaceTuition(Map.of(level1, "280.000", level2, "300.000", level3, "350.000"), NEXT));
        assertThat(monthsCharged(unpriced)).isEqualTo(LATER);
        assertThat(fees(unpriced, SECRETARY_A1).get("state").asString()).isEqualTo("CHARGED");
    }

    // AC-25, AC-26: the next brother, in another establishment too; the first ones never change
    @Test
    void enroll_brothers_rankAcrossEstablishments() {
        UUID family = students.family(ORG_A);
        UUID older = enrolled(family, level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID levelA2 = school.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PREPARATORY_7, "7B");
        plan(ESTABLISHMENT_A2, year2, levelA2, null);
        activate(ESTABLISHMENT_A2, year2);
        BigDecimal before = money(fees(older, OWNER_A), "total");

        UUID second = student(family, ESTABLISHMENT_A2);
        enroll(second, year2, levelA2);
        UUID third = student(family, ESTABLISHMENT_A1);
        enroll(third, year, level1);

        assertThat(rank(second)).isEqualTo(2);
        assertThat(rank(third)).isEqualTo(3);
        assertThat(money(fees(older, OWNER_A), "total")).isEqualByComparingTo(before);
        assertThat(installment(fees(third, OWNER_A), NEXT.toString())
                        .get("amount")
                        .asString())
                .isEqualTo("238.000");
    }

    // AC-31..AC-34: the preview tells what the change does; a SECRETARY cannot choose an earlier month
    @Test
    void changeLevel_previewEqualsChange() {
        UUID student = enrolled(students.family(ORG_A), level1, YEAR_START);
        UUID classA = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level1, "1B1", null);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        BigDecimal before = money(fees(student, OWNER_A), "total");

        ok(changePlacement(student, Map.of("offeredLevelId", level1, "schoolClassId", classA), SECRETARY_A1));
        assertThat(money(fees(student, OWNER_A), "total")).isEqualByComparingTo(before);

        JsonNode effect = effect(student, Map.of("action", "CHANGE_LEVEL", "offeredLevelId", level2), SECRETARY_A1);
        int changed = TODAY.getDayOfMonth() == 1 ? LATER + 1 : LATER;
        BigDecimal expected = money("20.000").multiply(BigDecimal.valueOf(changed));
        assertThat(money(effect, "difference")).isEqualByComparingTo(expected);
        assertThat(effect.get("periodAmountBefore").asString()).isEqualTo("280.000");
        assertThat(effect.get("periodAmountAfter").asString()).isEqualTo("300.000");
        assertThat(money(fees(student, OWNER_A), "total")).isEqualByComparingTo(before);

        Map<String, Object> earlier =
                new HashMap<>(Map.of("offeredLevelId", level2, "feesFromMonth", FIRST.toString()));
        assertProblem(changePlacement(student, earlier, SECRETARY_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        ok(changePlacement(student, Map.of("offeredLevelId", level2), SECRETARY_A1));
        assertThat(money(fees(student, OWNER_A), "total")).isEqualByComparingTo(money(effect, "totalAfter"));

        ok(changePlacement(
                student, new HashMap<>(Map.of("offeredLevelId", level1, "feesFromMonth", FIRST.toString())), OWNER_A));
        assertThat(money(fees(student, OWNER_A), "total")).isEqualByComparingTo(before);
    }

    // AC-37, AC-38: archive keeps what has begun; restore starts again with the current period, same discount
    @Test
    void archiveThenRestore() {
        UUID family = students.family(ORG_A);
        enrolled(family, level1, YEAR_START);
        UUID student = enrolled(family, level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        BigDecimal before = money(fees(student, OWNER_A), "total");
        JsonNode effect = effect(student, Map.of("action", "ARCHIVE", "date", TODAY.toString()), SECRETARY_A1);
        assertThat(money(effect, "staysDue").add(money(effect, "cancelled"))).isEqualByComparingTo(before);

        ok(archive(student, TODAY, SECRETARY_A1));

        JsonNode left = fees(student, OWNER_A);
        assertThat(left.get("state").asString()).isEqualTo("ENDED");
        assertThat(monthsCharged(student)).isEqualTo(BEGUN);
        assertThat(money(left, "total")).isEqualByComparingTo(money(effect, "staysDue"));

        ok(api.post(
                StudentCalls.student(student) + "/restore", Map.of("version", version(student)), DIRECTOR_A1, ORG_A));
        JsonNode back = fees(student, OWNER_A);
        assertThat(back.get("state").asString()).isEqualTo("CHARGED");
        assertThat(money(back, "total")).isEqualByComparingTo(before);
        assertThat(rank(student)).isEqualTo(2);
    }

    // Rule 4: archived with a past date by a SECRETARY: what is already due stays; by a DIRECTOR it goes
    @Test
    void archive_pastDate_dueStaysForSecretary() {
        LocalDate left = YEAR_START.plusDays(5);
        UUID bySecretary = enrolled(students.family(ORG_A), level1, YEAR_START);
        UUID byDirector = enrolled(students.family(ORG_A), level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        int started = months(FIRST, YearMonth.from(left));

        ok(archive(bySecretary, left, SECRETARY_A1));
        ok(archive(byDirector, left, DIRECTOR_A1));

        assertThat(monthsCharged(byDirector)).isEqualTo(started);
        assertThat(monthsCharged(bySecretary)).isGreaterThan(started).isLessThanOrEqualTo(BEGUN);
    }

    // AC-39: cancelled by a DIRECTOR with its fees; a SECRETARY cannot once something is due; then deletable
    @Test
    void cancelEnrollment_removesAutomaticFees() {
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        UUID student = register(level1, SECRETARY_A1);
        String enrollment = enrollmentUri(student);
        assertThat(effect(student, Map.of("action", "CANCEL_ENROLLMENT"), SECRETARY_A1)
                        .get("blockedBy")
                        .asString())
                .isEqualTo("installment.alreadyDue");
        assertProblem(api.delete(enrollment, SECRETARY_A1, ORG_A), HttpStatus.CONFLICT, "installment.alreadyDue");
        assertThat(count("installment")).isPositive();

        assertThat(api.delete(enrollment, DIRECTOR_A1, ORG_A)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(count("installment")).isZero();
        assertThat(count("student_fee_file")).isZero();
        ok(api.delete(StudentCalls.student(student) + "?version=" + version(student), DIRECTOR_A1, ORG_A));
    }

    // AC-39: a corrected installment blocks the cancel, for everyone
    @Test
    void cancelEnrollment_corrected_inUse() {
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        UUID student = register(level1, SECRETARY_A1);
        school.update("UPDATE installment SET corrected = true, amount = 1 WHERE student_id = ?", student);

        assertProblem(api.delete(enrollmentUri(student), OWNER_A, ORG_A), HttpStatus.CONFLICT, "enrollment.inUse");
        assertProblem(
                api.delete(StudentCalls.student(student) + "?version=" + version(student), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "student.inUse");
    }

    // AC-39, F-109 AC-12: an import with a level is charged, and its undo removes the fees
    @Test
    void importThenUndo_feesFollow() {
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        Map<String, Object> body = Map.of(
                "fileName",
                "eleves.xlsx",
                "placement",
                Map.of("offeredLevelId", level1),
                "families",
                List.of(Map.of(
                        "guardian",
                        Map.of("firstNameAr", "سامي", "lastNameAr", "الزواري", "phone", StudentTestData.nextPhone()),
                        "students",
                        List.of(
                                Map.of("firstNameAr", "لينا", "lastNameAr", "الزواري"),
                                Map.of("firstNameAr", "آدم", "lastNameAr", "الزواري")))));
        String imports = "/api/v1/establishments/" + ESTABLISHMENT_A1 + "/student-imports";
        JsonNode created = ok(api.post(imports, body, SECRETARY_A1, ORG_A));
        assertThat(count("student_fee_file")).isEqualTo(2);
        assertThat(school.count("SELECT count(*) FROM student_fee_file WHERE sibling_rank = 2"))
                .isEqualTo(1);

        ok(api.post(imports + "/" + created.get("id").asString() + "/undo", Map.of(), DIRECTOR_A1, ORG_A));
        assertThat(count("installment")).isZero();
        assertThat(count("student")).isZero();
    }

    // AC-35: the current period stays due in the old school, which still sees it; the new one starts after
    @Test
    void changeEstablishment_oldKeepsNewStarts() {
        UUID student = enrolled(students.family(ORG_A), level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID levelA2 = school.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PREPARATORY_7, "7B");
        plan(ESTABLISHMENT_A2, year2, levelA2, null);
        activate(ESTABLISHMENT_A2, year2);
        JsonNode effect = effect(
                student,
                Map.of(
                        "action",
                        "CHANGE_ESTABLISHMENT",
                        "establishmentId",
                        ESTABLISHMENT_A2,
                        "offeredLevelId",
                        levelA2),
                OWNER_A);
        assertThat(effect.get("newEstablishmentPeriodAmount").asString()).isEqualTo("280.000");
        assertThat(effect.get("newEstablishmentRegistrationFee").asString()).isEqualTo("150.000");

        ok(api.post(
                StudentCalls.student(student) + "/change-establishment",
                Map.of(
                        "version",
                        version(student),
                        "establishmentId",
                        ESTABLISHMENT_A2,
                        "enrollment",
                        Map.of("offeredLevelId", levelA2)),
                OWNER_A,
                ORG_A));

        JsonNode old = fees(student, ACCOUNTANT_A1);
        assertThat(old.get("state").asString()).isEqualTo("ENDED");
        assertThat(money(old, "total")).isEqualByComparingTo(money(effect, "staysDue"));
        JsonNode there = get(feesUri(ESTABLISHMENT_A2, year2, student), OWNER_A);
        assertThat(elements(there.get("installments")))
                .extracting(n -> n.get("periodKey").asString())
                .doesNotContain("ONCE")
                .hasSize(TODAY.getDayOfMonth() == 1 ? LATER + 1 : LATER);
        assertProblem(
                api.get(feesUri(ESTABLISHMENT_A2, year2, student), ACCOUNTANT_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-35, rule 7: moved without a level, enrolled there later: nothing twice, and the family sees both schools
    @Test
    void changeEstablishment_levelChosenLater_nothingTwice() {
        UUID family = students.family(ORG_A);
        UUID student = enrolled(family, level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        UUID year2 = school.runningYear(ORG_A, ESTABLISHMENT_A2);
        UUID levelA2 = school.level(ORG_A, ESTABLISHMENT_A2, year2, CatalogIds.PREPARATORY_7, "7B");
        plan(ESTABLISHMENT_A2, year2, levelA2, null);
        activate(ESTABLISHMENT_A2, year2);
        ok(api.post(
                StudentCalls.student(student) + "/change-establishment",
                Map.of("version", version(student), "establishmentId", ESTABLISHMENT_A2),
                OWNER_A,
                ORG_A));

        enroll(student, year2, levelA2);

        JsonNode there = get(feesUri(ESTABLISHMENT_A2, year2, student), OWNER_A);
        assertThat(elements(there.get("installments")))
                .extracting(n -> n.get("periodKey").asString())
                .doesNotContain("ONCE")
                .hasSize(TODAY.getDayOfMonth() == 1 ? LATER + 1 : LATER);
        BigDecimal old = money(fees(student, OWNER_A), "total");
        JsonNode seen = get(StudentCalls.family(family) + "/fees", OWNER_A);
        JsonNode child = seen.get("children").get(0);
        assertThat(money(child, "total")).isEqualByComparingTo(money(there, "total"));
        assertThat(elements(child.get("formerSchools"))).singleElement().satisfies(former -> {
            assertThat(former.get("establishment").get("id").asString()).isEqualTo(ESTABLISHMENT_A1.toString());
            assertThat(money(former, "total")).isEqualByComparingTo(old);
        });
        assertThat(money(seen, "total")).isEqualByComparingTo(old.add(money(there, "total")));
    }

    // AC-33: the fees charged once that are ticked count in the preview, for OWNER and DIRECTOR
    @Test
    void changeLevel_onceFeesTicked_previewEqualsChange() {
        UUID student = enrolled(students.family(ORG_A), level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        JsonNode plan = get(planUri(), OWNER_A);
        String registration = feeId(plan, "REGISTRATION");
        ok(api.put(
                planUri() + "/fees/" + registration,
                Map.of(
                        "version",
                        plan.get("version").asLong(),
                        "fee",
                        input(plan, "REGISTRATION", prices(level1, "150.000", level2, "180.000")),
                        "fromMonth",
                        FIRST.toString()),
                OWNER_A,
                ORG_A));
        Map<String, Object> change = Map.of("action", "CHANGE_LEVEL", "offeredLevelId", level2);
        JsonNode without = effect(student, change, OWNER_A);
        assertThat(without.get("onceFees").get(0).get("feeId").asString()).isEqualTo(registration);

        Map<String, Object> ticked = new HashMap<>(change);
        ticked.put("onceFeeIds", List.of(registration));
        assertProblem(
                api.post(feesUri(student) + "/effects", ticked, SECRETARY_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        JsonNode with = effect(student, ticked, OWNER_A);
        assertThat(money(with, "difference"))
                .isEqualByComparingTo(money(without, "difference").add(money("30.000")));

        ok(changePlacement(
                student, Map.of("offeredLevelId", level2, "onceFeeIds", List.of(registration)), DIRECTOR_A1));
        assertThat(money(fees(student, OWNER_A), "total")).isEqualByComparingTo(money(with, "totalAfter"));
    }

    // AC-34: typed today at the wrong level, charged since September: corrected the same day, from September
    @Test
    void changeLevel_onTheDayOfTheEnrollment_fromTheFirstPeriod() {
        UUID student = enrolled(students.family(ORG_A), level1, TODAY);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        BigDecimal before = money(fees(student, OWNER_A), "total");
        JsonNode effect = effect(student, Map.of("action", "CHANGE_LEVEL", "offeredLevelId", level2), DIRECTOR_A1);

        ok(changePlacement(student, Map.of("offeredLevelId", level2), DIRECTOR_A1));

        BigDecimal after = money(fees(student, OWNER_A), "total");
        assertThat(after).isEqualByComparingTo(before.add(money("20.000").multiply(BigDecimal.valueOf(MONTHS))));
        assertThat(after).isEqualByComparingTo(money(effect, "totalAfter"));
    }

    // AC-37: archived with a date before the last change of class: the preview says what the archive keeps
    @Test
    void archive_beforeTheLastPlacement_previewEqualsChange() {
        UUID student = enrolled(students.family(ORG_A), level1, YEAR_START);
        UUID classA = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level1, "1B1", null);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        ok(changePlacement(student, Map.of("offeredLevelId", level1, "schoolClassId", classA), DIRECTOR_A1));
        LocalDate left = YEAR_START.plusDays(5);
        JsonNode effect = effect(student, Map.of("action", "ARCHIVE", "date", left.toString()), DIRECTOR_A1);

        ok(archive(student, left, DIRECTOR_A1));

        assertThat(money(fees(student, OWNER_A), "total")).isEqualByComparingTo(money(effect, "staysDue"));
        assertThat(monthsCharged(student)).isEqualTo(BEGUN);
    }

    // AC-11: a fee charged once, without a date, from next month: for those already there and those who follow
    @Test
    void addFee_undatedFromNextMonth_chargesEverybody() {
        UUID here = enrolled(students.family(ORG_A), level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        BigDecimal before = money(fees(here, OWNER_A), "total");
        Map<String, Object> insurance = Map.of(
                "kind",
                "OTHER",
                "nameFr",
                "Assurance",
                "rhythm",
                "ONCE",
                "periods",
                List.of(Map.of("key", "ONCE")),
                "prices",
                prices(level1, "40.000", null, ""));

        JsonNode plan = ok(api.post(
                planUri() + "/fees",
                Map.of(
                        "version",
                        get(planUri(), OWNER_A).get("version").asLong(),
                        "fee",
                        insurance,
                        "fromMonth",
                        NEXT.toString()),
                OWNER_A,
                ORG_A));

        assertThat(money(fees(here, OWNER_A), "total")).isEqualByComparingTo(before.add(money("40.000")));
        UUID later = register(level1, SECRETARY_A1);
        assertThat(elements(fees(later, OWNER_A).get("installments")))
                .filteredOn(row -> row.get("feeNameFr").asString().equals("Assurance"))
                .singleElement()
                .satisfies(row -> assertThat(row.get("dueDate").asString())
                        .isEqualTo(NEXT.atDay(1).toString()));

        // stopped, it does not start again later
        String stop = planUri() + "/fees/" + feeId(plan, "TUITION") + "/stop";
        plan = ok(api.post(
                stop, Map.of("version", plan.get("version").asLong(), "fromMonth", NEXT.toString()), OWNER_A, ORG_A));
        assertProblem(
                api.post(
                        stop,
                        Map.of(
                                "version",
                                plan.get("version").asLong(),
                                "fromMonth",
                                NEXT.plusMonths(1).toString()),
                        OWNER_A,
                        ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
    }

    // AC-10: a discount planned for next month is not given to who arrives before it starts
    @Test
    void rulesFromNextMonth_notBefore() {
        UUID family = students.family(ORG_A);
        enrolled(family, level1, YEAR_START);
        String uri = planUri();
        JsonNode plan = ok(api.post(uri, Map.of(), OWNER_A, ORG_A)).get("plan");
        plan = put(uri, plan, "REGISTRATION", prices(level1, "150.000", level2, "150.000"));
        put(uri, plan, "TUITION", prices(level1, "280.000", level2, "300.000"));
        activate();
        plan = get(uri, OWNER_A);
        plan = ok(api.put(
                uri + "/discount-rules",
                Map.of(
                        "version",
                        plan.get("version").asLong(),
                        "rules",
                        Map.of(
                                "sibling",
                                List.of(Map.of("childRank", 2, "rate", "10")),
                                "siblingFeeIds",
                                List.of(feeId(plan, "TUITION")),
                                "staffFeeIds",
                                List.of()),
                        "fromMonth",
                        NEXT.toString()),
                OWNER_A,
                ORG_A));
        JsonNode rules = plan.get("discountRules");
        assertThat(elements(rules.get("sibling"))).isEmpty();
        assertThat(rules.get("upcoming").get(0).get("fromMonth").asString()).isEqualTo(NEXT.toString());

        UUID second = student(family);
        enroll(second, year, level1);

        JsonNode seen = fees(second, OWNER_A);
        assertThat(installment(seen, THIS_MONTH.toString()).get("amount").asString())
                .isEqualTo("280.000");
        assertThat(installment(seen, NEXT.toString()).get("amount").asString()).isEqualTo("252.000");
    }

    // AC-10, AC-11: the preview changes nothing and says exactly what the change does
    @Test
    void activePlan_priceDiscountAndStop_previewEqualsChange() {
        UUID family = students.family(ORG_A);
        UUID first = enrolled(family, level1, YEAR_START);
        UUID second = enrolled(family, level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        JsonNode plan = get(planUri(), OWNER_A);
        Map<String, Object> fee = tuition(plan, Map.of(level1, "290.000", level2, "300.000"));
        Map<String, Object> preview =
                new HashMap<>(Map.of("fromMonth", NEXT.toString(), "feeId", feeId(plan, "TUITION"), "fee", fee));
        BigDecimal before = total(first, second);

        JsonNode effect = ok(api.post(planUri() + "/change-previews", preview, OWNER_A, ORG_A));
        assertThat(effect.get("students").asInt()).isEqualTo(2);
        assertThat(money(effect, "difference"))
                .isEqualByComparingTo(money("19.000").multiply(BigDecimal.valueOf(LATER)));
        assertThat(total(first, second)).isEqualByComparingTo(before);
        assertThat(get(planUri(), OWNER_A)).isEqualTo(plan);

        ok(replaceTuition(Map.of(level1, "290.000", level2, "300.000"), NEXT));
        assertThat(total(first, second)).isEqualByComparingTo(before.add(money(effect, "difference")));
        assertThat(installment(fees(first, OWNER_A), THIS_MONTH.toString())
                        .get("amount")
                        .asString())
                .isEqualTo("280.000");

        Map<String, Object> rules = Map.of(
                "sibling",
                List.of(Map.of("childRank", 2, "rate", "50")),
                "siblingFeeIds",
                List.of(feeId(plan, "TUITION")),
                "staffFeeIds",
                List.of());
        ok(api.put(
                planUri() + "/discount-rules",
                Map.of(
                        "version",
                        get(planUri(), OWNER_A).get("version").asLong(),
                        "rules",
                        rules,
                        "fromMonth",
                        NEXT.toString()),
                OWNER_A,
                ORG_A));
        assertThat(installment(fees(second, OWNER_A), NEXT.toString())
                        .get("amount")
                        .asString())
                .isEqualTo("145.000");

        ok(api.post(
                planUri() + "/fees/" + feeId(plan, "TUITION") + "/stop",
                Map.of("version", get(planUri(), OWNER_A).get("version").asLong(), "fromMonth", NEXT.toString()),
                OWNER_A,
                ORG_A));
        assertThat(monthsCharged(first)).isEqualTo(BEGUN);
        assertProblem(
                api.delete(
                        planUri() + "/fees/" + feeId(plan, "TUITION") + "?version="
                                + get(planUri(), OWNER_A).get("version"),
                        OWNER_A,
                        ORG_A),
                HttpStatus.CONFLICT,
                "fee.inUse");
    }

    // AC-14: the first month of one student
    @Test
    void firstMonth_changedByDirectorOnly() {
        UUID student = enrolled(students.family(ORG_A), level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        String uri = feesUri(student) + "/first-month";
        Map<String, Object> body = new HashMap<>(
                Map.of("version", fees(student, OWNER_A).get("version").asLong(), "month", NEXT.toString()));

        assertProblem(api.put(uri, body, SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        JsonNode after = ok(api.put(uri, body, DIRECTOR_A1, ORG_A));
        assertThat(after.get("firstMonth").asString()).isEqualTo(NEXT.toString());
        assertThat(monthsCharged(student)).isEqualTo(LATER);
        assertProblem(api.put(uri, body, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "resource.conflict");
        body.put("version", after.get("version").asLong());
        body.put("month", FIRST.minusMonths(1).toString());
        assertProblem(api.put(uri, body, DIRECTOR_A1, ORG_A), HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(fixture.auditRows("studentFees.firstMonthChanged"))
                .filteredOn(row -> "ok".equals(row.get("outcome")))
                .singleElement()
                .satisfies(row -> assertThat(row.get("target_id")).isEqualTo(student));
    }

    // AC-16, AC-42: the family; a user of one school sees the amounts of its students only
    @Test
    void familyFees_scope() {
        UUID family = students.family(ORG_A);
        UUID here = enrolled(family, level1, YEAR_START);
        UUID there = student(family, ESTABLISHMENT_A2);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        String uri = StudentCalls.family(family) + "/fees";

        JsonNode owner = get(uri, OWNER_A);
        assertThat(owner.get("complete").asBoolean()).isTrue();
        assertThat(money(owner, "total")).isEqualByComparingTo(money(fees(here, OWNER_A), "total"));

        JsonNode secretary = get(uri, SECRETARY_A1);
        assertThat(secretary.get("complete").asBoolean()).isFalse();
        assertThat(secretary.get("canManage").asBoolean()).isFalse();
        JsonNode hidden = elements(secretary.get("children")).stream()
                .filter(child -> !child.get("inScope").asBoolean())
                .findFirst()
                .orElseThrow();
        assertThat(hidden.toString()).doesNotContain(there.toString());
        assertThat(hidden.path("total").isNull() || hidden.path("total").isMissingNode())
                .isTrue();
        UUID elsewhere = students.family(ORG_A);
        student(elsewhere, ESTABLISHMENT_A2);
        assertProblem(
                api.get(StudentCalls.family(elsewhere) + "/fees", SECRETARY_A1, ORG_A),
                HttpStatus.NOT_FOUND,
                "family.notFound");
    }

    // AC-43
    @Test
    void isolation_otherOrganization() {
        UUID family = students.family(ORG_A);
        UUID student = enrolled(family, level1, YEAR_START);
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        UUID yearB = school.runningYear(ORG_B, ESTABLISHMENT_B1);

        assertProblem(api.get(feesUri(student), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(
                api.get(feesUri(ESTABLISHMENT_B1, yearB, student), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "student.notFound");
        assertProblem(
                api.get(StudentCalls.family(family) + "/fees", OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "family.notFound");
        for (String table : List.of("installment", "student_fee_file")) {
            assertThat(school.count("SELECT count(*) FROM " + table + " WHERE tenant_id <> ?", ORG_A))
                    .isZero();
        }
    }

    // AC-7: two activations together, and an enrollment during an activation: everyone is charged once
    @Test
    void concurrency_activationAndEnrollment() {
        for (int i = 0; i < 20; i++) {
            enrolled(students.family(ORG_A), level1, YEAR_START);
        }
        List<UUID> arriving =
                Stream.generate(() -> student(students.family(ORG_A))).limit(4).toList();
        plan(ESTABLISHMENT_A1, year, level1, level2);
        Map<String, Object> body = activation(get(planUri(), OWNER_A));

        List<CompletableFuture<Integer>> activations = new ArrayList<>();
        List<CompletableFuture<Integer>> enrollments = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            activations.add(status(() -> api.post(planUri() + "/activate", body, OWNER_A, ORG_A)));
        }
        arriving.forEach(id -> enrollments.add(status(() -> enrollment(id, year, level1))));

        assertThat(activations.stream().map(CompletableFuture::join)).containsExactlyInAnyOrder(200, 409);
        assertThat(enrollments.stream().map(CompletableFuture::join)).containsOnly(201);
        assertThat(count("student_fee_file")).isEqualTo(24);
        assertThat(arriving).allSatisfy(id -> assertThat(monthsCharged(id)).isGreaterThanOrEqualTo(LATER + 1));
    }

    // Design, Discounts: two brothers saved at the same time never get the same rank
    @Test
    void concurrency_brothers_differentRanks() {
        plan(ESTABLISHMENT_A1, year, level1, level2);
        activate();
        UUID family = students.family(ORG_A);
        List<UUID> brothers = List.of(student(family), student(family), student(family));

        List<Integer> statuses =
                brothers.stream().map(id -> status(() -> enrollment(id, year, level1))).toList().stream()
                        .map(CompletableFuture::join)
                        .toList();

        assertThat(statuses).containsOnly(201);
        assertThat(brothers.stream().map(this::rank)).containsExactlyInAnyOrder(1, 2, 3);
    }

    // AC-46
    @Test
    void activate_1500Students_under30Seconds() {
        school.update(
                "WITH f AS (INSERT INTO family (id, tenant_id)"
                        + " SELECT ('00000000-0000-7000-9000-' || lpad(n::text, 12, '0'))::uuid, ?"
                        + " FROM generate_series(1, 750) n RETURNING id, tenant_id)"
                        + " INSERT INTO guardian (tenant_id, family_id, last_name_fr, first_name_fr, relationship, phone,"
                        + " is_primary, search_text, sort_key_fr, name_norm_version)"
                        + " SELECT tenant_id, id, 'Testeur', 'Parent', 'MOTHER', '+2168' || right(id::text, 7), true,"
                        + " 'testeur parent', 'testeur parent', 1 FROM f",
                ORG_A);
        school.update(
                "INSERT INTO student (id, tenant_id, family_id, establishment_id, matricule, last_name_fr, first_name_fr,"
                        + " search_text, name_key_fr, sort_key_fr, name_norm_version)"
                        + " SELECT ('00000000-0000-7000-9001-' || lpad(n::text, 12, '0'))::uuid, ?,"
                        + " ('00000000-0000-7000-9000-' || lpad(((n + 1) / 2)::text, 12, '0'))::uuid, ?, 'P' || n,"
                        + " 'Test', 'Eleve', 'test eleve', 'test eleve', 'test eleve', 1 FROM generate_series(1, 1500) n",
                ORG_A,
                ESTABLISHMENT_A1);
        school.update(
                "INSERT INTO enrollment (id, tenant_id, student_id, establishment_id, academic_year_id, enrolled_on)"
                        + " SELECT gen_random_uuid(), tenant_id, id, establishment_id, ?, ? FROM student"
                        + " WHERE matricule LIKE 'P%'",
                year, YEAR_START);
        school.update(
                "INSERT INTO enrollment_placement (tenant_id, enrollment_id, academic_year_id, offered_level_id, from_date)"
                        + " SELECT tenant_id, id, academic_year_id, ?, enrolled_on FROM enrollment",
                level1);
        plan(ESTABLISHMENT_A1, year, level1, level2);

        Instant start = Instant.now();
        activate();
        Duration elapsed = Duration.between(start, Instant.now());

        assertThat(count("installment")).isEqualTo(1500L * (MONTHS + 1));
        assertThat(school.count("SELECT count(*) FROM student_fee_file WHERE sibling_rank = 2"))
                .isEqualTo(750);
        assertThat(elapsed).isLessThan(Duration.ofSeconds(30));
    }

    // ---------------------------------------------------------------------------------- helpers

    private static int months(YearMonth from, YearMonth to) {
        return (int) from.until(to, java.time.temporal.ChronoUnit.MONTHS) + 1;
    }

    private String planUri() {
        return ApiCalls.year(ESTABLISHMENT_A1, year) + "/fee-plan";
    }

    private static String feesUri(UUID establishment, UUID yearId, UUID student) {
        return ApiCalls.year(establishment, yearId) + "/student-fees/" + student;
    }

    private String feesUri(UUID student) {
        return feesUri(ESTABLISHMENT_A1, year, student);
    }

    private JsonNode fees(UUID student, TestUser user) {
        return get(feesUri(student), user);
    }

    private JsonNode get(String uri, TestUser user) {
        return ok(api.get(uri, user, ORG_A));
    }

    /** Registration 150; tuition 280 and 300 a month; sibling 10, 15, 20 %. */
    private void plan(UUID establishment, UUID yearId, UUID first, @Nullable UUID second) {
        String uri = ApiCalls.year(establishment, yearId) + "/fee-plan";
        JsonNode plan = ok(api.post(uri, Map.of(), OWNER_A, ORG_A)).get("plan");
        plan = put(uri, plan, "REGISTRATION", prices(first, "150.000", second, "150.000"));
        plan = put(uri, plan, "TUITION", prices(first, "280.000", second, "300.000"));
        ok(api.put(
                uri + "/discount-rules",
                Map.of(
                        "version",
                        plan.get("version").asLong(),
                        "rules",
                        Map.of(
                                "sibling",
                                List.of(
                                        Map.of("childRank", 2, "rate", "10"),
                                        Map.of("childRank", 3, "rate", "15"),
                                        Map.of("childRank", 4, "rate", "20")),
                                "siblingFeeIds",
                                List.of(feeId(plan, "TUITION")),
                                "staffFeeIds",
                                List.of())),
                OWNER_A,
                ORG_A));
    }

    private JsonNode put(String uri, JsonNode plan, String kind, List<Map<String, Object>> prices) {
        return ok(api.put(
                uri + "/fees/" + feeId(plan, kind),
                Map.of("version", plan.get("version").asLong(), "fee", input(plan, kind, prices)),
                OWNER_A,
                ORG_A));
    }

    private static List<Map<String, Object>> prices(UUID a, String first, @Nullable UUID b, String second) {
        Map<String, Object> one = Map.of("offeredLevelId", a, "amount", first);
        return b == null ? List.of(one) : List.of(one, Map.of("offeredLevelId", b, "amount", second));
    }

    private static Map<String, Object> input(JsonNode plan, String kind, List<Map<String, Object>> prices) {
        JsonNode fee = fee(plan, kind);
        Map<String, Object> input = new HashMap<>();
        input.put("kind", kind);
        input.put("nameFr", fee.get("nameFr").asString());
        input.put("rhythm", fee.get("rhythm").asString());
        input.put(
                "periods",
                elements(fee.get("periods")).stream()
                        .map(p -> Map.of("key", p.get("key").asString()))
                        .toList());
        input.put("prices", prices);
        return input;
    }

    private static Map<String, Object> tuition(JsonNode plan, Map<UUID, String> prices) {
        return input(
                plan,
                "TUITION",
                prices.entrySet().stream()
                        .map(e -> Map.<String, Object>of("offeredLevelId", e.getKey(), "amount", e.getValue()))
                        .toList());
    }

    private MvcTestResult replaceTuition(Map<UUID, String> prices, YearMonth from) {
        JsonNode plan = get(planUri(), OWNER_A);
        return api.put(
                planUri() + "/fees/" + feeId(plan, "TUITION"),
                Map.of(
                        "version",
                        plan.get("version").asLong(),
                        "fee",
                        tuition(plan, prices),
                        "fromMonth",
                        from.toString()),
                OWNER_A,
                ORG_A);
    }

    private static Map<String, Object> activation(JsonNode plan) {
        return new HashMap<>(Map.of("version", plan.get("version").asLong(), "lateStudents", "BILLING_START"));
    }

    private JsonNode activate() {
        return activate(ESTABLISHMENT_A1, year);
    }

    private JsonNode activate(UUID establishment, UUID yearId) {
        String uri = ApiCalls.year(establishment, yearId) + "/fee-plan";
        return ok(api.post(uri + "/activate", activation(get(uri, OWNER_A)), OWNER_A, ORG_A));
    }

    private UUID student(UUID family) {
        return student(family, ESTABLISHMENT_A1);
    }

    private UUID student(UUID family, UUID establishment) {
        return students.student(ORG_A, family, establishment, "F-%03d".formatted(++matricules));
    }

    private UUID enrolled(UUID family, UUID level, LocalDate from) {
        UUID student = student(family);
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, year, level, null, from);
        return student;
    }

    private MvcTestResult enrollment(UUID student, UUID yearId, UUID level) {
        return api.post(
                EnrollmentTestData.enrollments(student),
                Map.of("academicYearId", yearId, "offeredLevelId", level),
                OWNER_A,
                ORG_A);
    }

    private void enroll(UUID student, UUID yearId, UUID level) {
        ok(enrollment(student, yearId, level));
    }

    private UUID register(UUID level, TestUser user) {
        Map<String, Object> input = StudentCalls.studentInput(
                "Testeur", "Enfant " + (char) ('A' + ++matricules), "المختبر", "طفل", null, ESTABLISHMENT_A1);
        input.put("enrollment", Map.of("offeredLevelId", level));
        JsonNode created = new StudentCalls(mvc, fixture)
                .registered(StudentCalls.registration(StudentTestData.nextPhone(), input), user, ORG_A);
        return StudentCalls.id(created, "studentId");
    }

    private JsonNode onlyEnrollment(UUID student) {
        return get(EnrollmentTestData.enrollments(student), OWNER_A)
                .get("content")
                .get(0);
    }

    private String enrollmentUri(UUID student) {
        JsonNode enrollment = onlyEnrollment(student);
        return EnrollmentTestData.enrollment(
                        student, UUID.fromString(enrollment.get("id").asString()))
                + "?version=" + enrollment.get("version");
    }

    private MvcTestResult changePlacement(UUID student, Map<String, Object> body, TestUser user) {
        JsonNode enrollment = onlyEnrollment(student);
        Map<String, Object> request = new HashMap<>(body);
        request.put("version", enrollment.get("version").asLong());
        return api.post(
                EnrollmentTestData.placements(
                        student, UUID.fromString(enrollment.get("id").asString())),
                request,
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

    private JsonNode effect(UUID student, Map<String, Object> body, TestUser user) {
        return ok(api.post(feesUri(student) + "/effects", body, user, ORG_A));
    }

    private int rank(UUID student) {
        return (int) school.count("SELECT sibling_rank FROM student_fee_file WHERE student_id = ?", student);
    }

    private long count(String table) {
        return school.count("SELECT count(*) FROM " + table);
    }

    private int monthsCharged(UUID student) {
        return (int) school.count(
                "SELECT count(*) FROM installment WHERE student_id = ? AND status = 'ACTIVE' AND period_key <> 'ONCE'",
                student);
    }

    private BigDecimal total(UUID... ids) {
        return Stream.of(ids).map(id -> money(fees(id, OWNER_A), "total")).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static CompletableFuture<Integer> status(java.util.function.Supplier<MvcTestResult> call) {
        return CompletableFuture.supplyAsync(() -> call.get().getResponse().getStatus());
    }

    private static JsonNode installment(JsonNode fees, String key) {
        return elements(fees.get("installments")).stream()
                .filter(row -> row.get("periodKey").asString().equals(key))
                .findFirst()
                .orElseThrow();
    }

    private static JsonNode fee(JsonNode plan, String kind) {
        return elements(plan.get("fees")).stream()
                .filter(fee -> fee.get("kind").asString().equals(kind))
                .findFirst()
                .orElseThrow();
    }

    private static String feeId(JsonNode plan, String kind) {
        return fee(plan, kind).get("id").asString();
    }

    private static List<JsonNode> elements(JsonNode array) {
        return StreamSupport.stream(array.spliterator(), false).toList();
    }

    private static BigDecimal money(String value) {
        return new BigDecimal(value);
    }

    private static BigDecimal money(JsonNode node, String field) {
        return new BigDecimal(node.get(field).asString());
    }

    private static JsonNode ok(MvcTestResult result) {
        int status = result.getResponse().getStatus();
        assertThat(status).as(() -> status + " " + Json.body(result)).isBetween(200, 201);
        return Json.body(result);
    }
}
