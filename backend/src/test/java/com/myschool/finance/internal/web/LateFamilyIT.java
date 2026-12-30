package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.DAY;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.exampleMeans;
import static com.myschool.testsupport.PaymentSchool.ok;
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

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-106 part B: late families, numbers for everybody, totals of the OWNER (AC-1 to AC-16, AC-29 to AC-36). */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class LateFamilyIT {

    /** The day of the example of the spec. */
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
    }

    // ------------------------------------------------------------------------------------- the example

    // The example of the spec on 23 December, to the millime: the line, the totals, the year in four parts
    // (AC-1, AC-7, AC-29, AC-30, AC-32)
    @Test
    void example_23December() {
        JsonNode payment = example();

        JsonNode page = late("", SECRETARY_A1);
        assertThat(page.get("page").get("totalElements").asInt()).isEqualTo(1);
        JsonNode line = page.get("content").get(0);
        assertThat(line.get("late").asString()).isEqualTo("1098.000");
        assertThat(line.get("lateSince").asString()).isEqualTo("2026-10-05");
        assertThat(line.get("lateDays").asInt()).isEqualTo(79);
        assertThat(line.get("lateOfEarlierYears").asString()).isEqualTo("0.000");
        assertThat(line.get("toCome").asString()).isEqualTo("3732.000");
        assertThat(line.get("credit").asString()).isEqualTo("0.000");
        assertThat(line.get("rejectedCheque").asBoolean()).isTrue();
        assertThat(elements(line.get("students")).stream()
                        .map(item -> item.get("student").get("matricule").asString() + " "
                                + item.get("levelShortCode").asString() + " "
                                + item.get("late").asString() + " " + item.get("former")))
                .containsExactly("00131 1B 414.000 false", "00132 1B 684.000 false");
        assertThat(line.get("contact").get("phone").asString()).startsWith("+216");
        assertThat(line.get("contact").get("guardian").get("primary").asBoolean())
                .isTrue();

        JsonNode totals = totals("");
        assertThat(totals.get("late").asString()).isEqualTo("1098.000");
        assertThat(totals.get("lateFamilies").asInt()).isEqualTo(1);
        assertThat(totals.get("toCome").asString()).isEqualTo("3732.000");
        assertThat(totals.get("foundLate").isNull()).isTrue();
        assertThat(elements(totals.get("cheques")).stream()
                        .map(item -> item.get("group").asString() + " " + item.get("count") + " "
                                + item.get("total").asString()))
                .containsExactly("TO_DEPOSIT 1 700.000", "UPCOMING 0 0.000", "DEPOSITED 0 0.000", "REJECTED 1 622.000");
        JsonNode year = totals.get("year");
        assertThat(List.of("charged", "paid", "covered", "late", "toCome").stream()
                        .map(field -> year.get(field).asString()))
                .containsExactly("6430.000", "900.000", "700.000", "1098.000", "3732.000");

        // cheque B is rejected too
        ok(school.status(payment, 2, "reject", TODAY, OWNER_A));
        assertThat(late("", OWNER_A).get("content").get(0).get("late").asString())
                .isEqualTo("1798.000");
        assertThat(totals("").get("late").asString()).isEqualTo("1798.000");
    }

    // AC-5: the same amounts as the page of the family at the same moment; AC-11: right at the next load
    @Test
    void line_sameAsFamilyAccount() {
        example();
        assertSameAsAccount();
        school.paid(List.of(cash("300.000")));
        assertSameAsAccount();
        assertThat(late("", OWNER_A).get("content").get(0).get("late").asString())
                .isEqualTo("798.000");
        // everything late is paid: the cheque does not count any more, and the family is gone
        school.paid(List.of(cash("798.000")));
        assertThat(late("", OWNER_A).get("content")).isEmpty();
    }

    private void assertSameAsAccount() {
        JsonNode line = late("", OWNER_A).get("content").get(0);
        List<JsonNode> open = elements(school.account(OWNER_A).get("installments"));
        BigDecimal late = open.stream()
                .filter(item -> item.get("label").asString().equals("LATE"))
                .map(item -> new BigDecimal(item.get("left").asString()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(new BigDecimal(line.get("late").asString())).isEqualByComparingTo(late);
        assertThat(new BigDecimal(line.get("late").asString())
                        .add(new BigDecimal(line.get("toCome").asString())))
                .isEqualByComparingTo(
                        school.account(OWNER_A).get("balance").get("left").asString());
    }

    // ------------------------------------------------------------------------------------- the rule

    // AC-2: due today is not late, and the day is the day in Tunis
    @Test
    void late_beginsTheDayAfter_inTunis() {
        // September
        school.paid(List.of(cash("832.000")));
        clock.set(LocalDate.of(2026, 10, 5));
        assertThat(late("", OWNER_A).get("content")).isEmpty();
        clock.set(Instant.parse("2026-10-05T22:59:00Z"));
        assertThat(late("", OWNER_A).get("content")).isEmpty();
        // 00:00 in Tunis
        clock.set(Instant.parse("2026-10-05T23:00:00Z"));
        JsonNode line = late("", OWNER_A).get("content").get(0);
        assertThat(line.get("lateDays").asInt()).isEqualTo(1);
        assertThat(line.get("rejectedCheque").asBoolean()).isFalse();
        // a covered part is not late
        school.paid(List.of(cheque("10000.000", "1", "2027-06-01")));
        assertThat(late("", OWNER_A).get("content")).isEmpty();
        assertThat(late("", OWNER_A).get("page").get("totalElements").asInt()).isZero();
    }

    // AC-3, AC-6, AC-14: a debt of an ended year, with a credit that is shown and not taken off
    @Test
    void earlierYear_andCredit() {
        clock.set(LocalDate.of(2027, 8, 1));
        ok(school.record(school.request(school.family, List.of(cash("50.000")), List.of()), OWNER_A));
        UUID next = school.year(ESTABLISHMENT_A1, 2027);
        clock.set(LocalDate.of(2027, 10, 20));

        JsonNode line = late("", SECRETARY_A1).get("content").get(0);
        assertThat(line.get("late").asString()).isEqualTo("6430.000");
        assertThat(line.get("lateOfEarlierYears").asString()).isEqualTo("6430.000");
        assertThat(line.get("credit").asString()).isEqualTo("50.000");
        // the class of today: not enrolled this year
        assertThat(line.get("students").get(0).get("levelShortCode").isNull()).isTrue();
        assertThat(late("&offeredLevelId=" + school.level, OWNER_A).get("content"))
                .isEmpty();
        JsonNode totals = totals("");
        assertThat(totals.get("lateOfEarlierYears").asString()).isEqualTo("6430.000");
        assertThat(totals.get("year").get("academicYearLabel").asString()).isEqualTo("2027-2028");
        assertThat(totals.get("year").get("charged").asString()).isEqualTo("0.000");
        assertThat(next).isNotNull();
    }

    // ------------------------------------------------------------------------------------- sort and filters

    // AC-12 to AC-16: order, filters together, amounts never changed by a filter
    @Test
    void sortAndFilters() {
        EnrollmentTestData places = new EnrollmentTestData(fixture);
        UUID classA = places.schoolClass(ORG_A, ESTABLISHMENT_A1, school.year, school.level2, "2B-A", 30);
        JsonNode payment = example();
        UUID small = school.family();
        UUID omar = school.child(small, "00300", "Omar", "عمر");
        clock.set(LocalDate.of(2026, 11, 20));
        ok(school.api.post(
                EnrollmentTestData.enrollments(omar),
                Map.of("academicYearId", school.year, "offeredLevelId", school.level2, "schoolClassId", classA),
                OWNER_A,
                ORG_A));
        clock.set(TODAY);

        assertThat(families("")).containsExactly(school.family, small);
        assertThat(families("&sort=lateSince,asc").getFirst()).isEqualTo(school.family);
        assertThat(families("&sort=late,desc&page=1&size=1")).containsExactly(small);
        assertThat(families("&q=omar")).containsExactly(small);
        assertThat(families("&q=عمر")).containsExactly(small);
        assertThat(families("&q=00131")).containsExactly(school.family);
        assertThat(families("&offeredLevelId=" + school.level2)).containsExactly(small);
        assertThat(families("&schoolClassId=" + classA)).containsExactly(small);
        assertThat(families("&schoolClassId=" + classA + "&q=meriem")).isEmpty();
        assertThat(families("&rejectedCheque=true")).containsExactly(school.family);
        assertThat(families("&lateDays=OVER_60")).containsExactly(school.family);
        assertThat(families("&lateDays=UP_TO_30&rejectedCheque=true")).isEmpty();
        assertThat(families("&former=true")).isEmpty();
        JsonNode line = late("&q=omar", OWNER_A).get("content").get(0);
        assertThat(line.get("students").get(0).get("className").asString()).isEqualTo("2B-A");

        // one child in the class of the filter: still the whole amount of the family
        school.update(
                "UPDATE enrollment_placement SET school_class_id = ?, offered_level_id = ? WHERE enrollment_id ="
                        + " (SELECT id FROM enrollment WHERE student_id = ?)",
                classA,
                school.level2,
                school.child1);
        JsonNode whole = late("&schoolClassId=" + classA + "&q=meriem", OWNER_A)
                .get("content")
                .get(0);
        assertThat(whole.get("late").asString()).isEqualTo("1098.000");
        assertThat(whole.get("students")).hasSize(2);
        // the total of the lines found
        JsonNode totals = totals("?q=meriem");
        assertThat(totals.get("foundLate").asString()).isEqualTo("1098.000");
        assertThat(new BigDecimal(totals.get("late").asString())).isGreaterThan(new BigDecimal("1098.000"));

        // replaced: the rejected cheque is history
        ok(school.status(payment, 1, "put-back", null, OWNER_A));
        assertThat(families("&rejectedCheque=true")).isEmpty();
        assertProblem(
                school.api.get(uri("late-families") + "?sort=name,asc", OWNER_A, ORG_A),
                HttpStatus.BAD_REQUEST,
                "request.invalid");
        // AC-1: a child who owes nothing has a class too
        school.update("UPDATE installment SET due_date = DATE '2027-06-05' WHERE student_id = ?", school.child2);
        assertThat(elements(late("&q=meriem", OWNER_A).get("content").get(0).get("students")).stream()
                        .map(item -> item.get("levelShortCode").isNull()))
                .containsExactly(false, false);
    }

    // AC-7: a rejected cheque of a cancelled payment does not mark the family
    @Test
    void rejectedCheque_paymentCancelled_notMarked() {
        JsonNode payment = example();
        ok(school.cancel(payment, OWNER_A));
        assertThat(late("", OWNER_A).get("content").get(0).get("rejectedCheque").asBoolean())
                .isFalse();
    }

    // ------------------------------------------------------------------------------------- who left

    // AC-8, AC-9: the former school keeps the line, and never gets a phone; the OWNER can call
    @Test
    void formerStudents_noPhoneForTheFormerSchool() {
        example();
        school.child(
                school.family,
                ESTABLISHMENT_A2,
                "HID-77",
                new com.myschool.student.PersonNames("Ben Salah", "Invisible", "بن صالح", "خفي"));
        school.update(
                "UPDATE student SET establishment_id = ? WHERE id IN (?, ?)",
                ESTABLISHMENT_A2,
                school.child1,
                school.child2);

        for (TestUser user : List.of(SECRETARY_A1, ACCOUNTANT_A1, DIRECTOR_A1)) {
            JsonNode page = late("&former=true", user);
            JsonNode line = page.get("content").get(0);
            assertThat(line.get("late").asString()).isEqualTo("1098.000");
            assertThat(line.get("family").get("visible").asBoolean()).isFalse();
            assertThat(line.get("contact").isNull()).isTrue();
            assertThat(line.get("students").get(0).get("former").asBoolean()).isTrue();
            assertThat(line.get("guardians").get(0).get("firstNameFr").asString())
                    .isEqualTo("Parent");
            assertThat(page.toString()).doesNotContain("+216", "Invisible", "HID-77", "خفي");
        }
        assertThat(late("", OWNER_A)
                        .get("content")
                        .get(0)
                        .get("contact")
                        .get("phone")
                        .asString())
                .startsWith("+216");
        assertThat(late("&q=invisible", SECRETARY_A1).get("content")).isEmpty();
        // nothing is due in the other school
        assertThat(ok(school.api.get(ApiCalls.establishment(ESTABLISHMENT_A2) + "/late-families", OWNER_A, ORG_A))
                        .get("content"))
                .isEmpty();
    }

    // AC-8: archived; and a guardian without a phone (F-109)
    @Test
    void archivedStudent_isFormer_andPhoneMayBeMissing() {
        example();
        school.update(
                "UPDATE student SET status = 'ARCHIVED', archived_on = DATE '2026-12-01', archive_reason = 'LEFT' WHERE id = ?",
                school.child1);
        school.update("UPDATE guardian SET phone = NULL WHERE family_id = ?", school.family);
        JsonNode line = late("&former=true", SECRETARY_A1).get("content").get(0);
        assertThat(elements(line.get("students")).stream()
                        .map(item -> item.get("former").asBoolean()))
                .containsExactly(true, false);
        assertThat(line.get("contact").get("phone").isNull()).isTrue();
    }

    // ------------------------------------------------------------------------------------- numbers

    // AC-33, AC-35, AC-36: numbers without any amount
    @Test
    void overview() {
        example();
        UUID unpriced = school.child(school.family(), "00301", "Omar", "عمر");
        UUID level3 = new EnrollmentTestData(fixture)
                .level(ORG_A, ESTABLISHMENT_A1, school.year, com.myschool.testsupport.CatalogIds.PRIMARY_3, "3B");
        school.enroll(unpriced, school.year, level3);

        JsonNode numbers = ok(school.api.get(uri("money-overview"), SECRETARY_A1, ORG_A));
        assertThat(numbers.get("charged").asBoolean()).isTrue();
        assertThat(numbers.get("yearCharged").asBoolean()).isTrue();
        assertThat(numbers.get("lateFamilies").asInt()).isEqualTo(1);
        assertThat(numbers.get("nextDueDate").asString()).isEqualTo("2027-01-05");
        assertThat(numbers.get("anyCheque").asBoolean()).isTrue();
        assertThat(numbers.get("unpricedStudents").asInt()).isEqualTo(1);
        assertThat(elements(numbers.get("cheques")).stream()
                        .map(item -> item.get("group").asString() + " " + item.get("count")))
                .containsExactly("TO_DEPOSIT 1", "UPCOMING 0", "DEPOSITED 0", "REJECTED 1");
        assertThat(numbers.toString()).doesNotContain(".000");
    }

    // AC-35: the next school year began, its prices are not active yet: nobody can say who is late in it
    @Test
    void overview_newYearNotCharged() {
        school.year(ESTABLISHMENT_A1, 2027);
        clock.set(LocalDate.of(2027, 10, 20));
        JsonNode numbers = ok(school.api.get(uri("money-overview"), SECRETARY_A1, ORG_A));
        assertThat(numbers.get("charged").asBoolean()).isTrue();
        assertThat(numbers.get("yearCharged").asBoolean()).isFalse();
    }

    // AC-35: prices not active: late amounts are not known
    @Test
    void overview_nothingCharged() {
        school = new PaymentSchool(fixture, mvc, clock).openEmpty();
        JsonNode numbers = ok(school.api.get(uri("money-overview"), OWNER_A, ORG_A));
        assertThat(numbers.get("charged").asBoolean()).isFalse();
        assertThat(numbers.get("anyCheque").asBoolean()).isFalse();
        assertThat(numbers.get("nextDueDate").isNull()).isTrue();
        assertThat(numbers.get("lateFamilies").asInt()).isZero();
        // a school without any year
        JsonNode empty = ok(school.api.get(ApiCalls.establishment(ESTABLISHMENT_A2) + "/money-totals", OWNER_A, ORG_A));
        assertThat(empty.get("year").isNull()).isTrue();
        assertThat(empty.get("late").asString()).isEqualTo("0.000");
    }

    // ------------------------------------------------------------------------------------- access

    // AC-31, AC-37: the totals are for the OWNER, and nowhere else
    @Test
    void roles() {
        example();
        for (TestUser user : List.of(DIRECTOR_A1, ACCOUNTANT_A1, SECRETARY_A1, TEACHER_A)) {
            assertProblem(school.api.get(uri("money-totals"), user, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
        assertProblem(school.api.get(uri("late-families"), TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(school.api.get(uri("money-overview"), TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(late("", DIRECTOR_A1).propertyNames()).containsExactlyInAnyOrder("content", "page");
        // reading writes no audit event
        int events = fixture.auditRows().size();
        late("", OWNER_A);
        totals("");
        assertThat(fixture.auditRows()).hasSize(events);
    }

    // AC-38
    @Test
    void otherOrganization_nothing() {
        example();
        String base = ApiCalls.establishment(ESTABLISHMENT_B1);
        for (String query : List.of("", "?q=meriem", "?offeredLevelId=" + school.level, "?rejectedCheque=true")) {
            assertThat(Json.body(school.api.get(base + "/late-families" + query, OWNER_B, ORG_B))
                            .get("content"))
                    .as(query)
                    .isEmpty();
            assertThat(Json.body(school.api.get(base + "/money-totals" + query, OWNER_B, ORG_B))
                            .get("late")
                            .asString())
                    .as(query)
                    .isEqualTo("0.000");
        }
        JsonNode numbers = Json.body(school.api.get(base + "/money-overview", OWNER_B, ORG_B));
        assertThat(numbers.get("charged").asBoolean()).isFalse();
        assertThat(numbers.get("anyCheque").asBoolean()).isFalse();
        for (String path : List.of("late-families", "money-totals", "money-overview")) {
            assertProblem(school.api.get(uri(path), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        }
    }

    // AC-43: a suspended organization reads
    @Test
    void suspendedOrganization_reads() {
        JsonNode payment = example();
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");
        assertThat(late("", SECRETARY_A1).get("content")).hasSize(1);
        assertThat(school.api.post(
                        uri("cheque-deposits"),
                        Map.of(
                                "date",
                                TODAY,
                                "cheques",
                                List.of(Map.of(
                                        "id",
                                        payment.get("means").get(2).get("id").asString(),
                                        "version",
                                        0))),
                        OWNER_A,
                        ORG_A))
                .hasStatus(HttpStatus.FORBIDDEN);
    }

    // AC-39
    @Test
    void logs_noPersonalData(CapturedOutput output) {
        example();
        String phone = late("&q=meriem", OWNER_A)
                .get("content")
                .get(0)
                .get("contact")
                .get("phone")
                .asString();
        totals("?q=ben salah");
        for (String value : List.of("meriem", "Meriem", "ben salah", "Ben Salah", "1098", phone)) {
            assertThat(output.getAll()).doesNotContain(value);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    /** Cheque A rejected on 8 October, cheque B still in the drawer; today is 23 December. */
    private JsonNode example() {
        clock.set(DAY);
        JsonNode payment = school.paid(exampleMeans());
        clock.set(LocalDate.of(2026, 10, 8));
        ok(school.status(payment, 1, "reject", LocalDate.of(2026, 10, 8), OWNER_A));
        clock.set(TODAY);
        return payment;
    }

    private static String uri(String path) {
        return ApiCalls.establishment(ESTABLISHMENT_A1) + "/" + path;
    }

    private JsonNode late(String query, TestUser user) {
        return school.get(uri("late-families") + "?x=1" + query, user);
    }

    private JsonNode totals(String query) {
        return school.get(uri("money-totals") + query, OWNER_A);
    }

    private List<UUID> families(String query) {
        return elements(late(query, OWNER_A).get("content")).stream()
                .map(item -> UUID.fromString(item.get("family").get("id").asString()))
                .toList();
    }
}
