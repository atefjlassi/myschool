package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.DAY;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.exampleMeans;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.PaymentSchool.payments;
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
import static org.assertj.core.api.Assertions.within;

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
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-106 part C: the payment table, one click, undo (AC-45 to AC-59). */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class PaymentGridIT {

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

    // ------------------------------------------------------------------------------------- table

    // The example of the spec on 23 December, to the millime (AC-45, AC-46, AC-29)
    @Test
    void example_23December() {
        example();
        JsonNode grid = grid(SECRETARY_A1);
        assertThat(grid.get("months")).hasSize(10);
        assertThat(grid.get("months").get(0).asString()).isEqualTo("2026-09");
        assertThat(grid.get("months").get(9).asString()).isEqualTo("2027-06");
        assertThat(grid.get("currentMonth").asString()).isEqualTo("2026-12");
        assertThat(grid.get("closed").asBoolean()).isFalse();
        assertThat(grid.get("earliestPaymentDate").asString()).isEqualTo("2026-12-16");
        assertThat(grid.get("classes")).isEmpty();
        JsonNode child1 = row(grid, school.child1);
        assertThat(cells(child1))
                .startsWith(
                        "2026-09 PAID 0.000",
                        "2026-10 LATE 212.000",
                        "2026-11 LATE 68.000",
                        "2026-12 LATE 134.000",
                        "2027-01 UPCOMING 280.000")
                .hasSize(10);
        assertThat(child1.get("late").asString()).isEqualTo("414.000");
        assertThat(child1.get("rejectedCheque").asBoolean()).isTrue();
        assertThat(child1.get("former").asBoolean()).isFalse();
        JsonNode child2 = row(grid, school.child2);
        assertThat(cells(child2)).contains("2026-11 COVERED_BY_CHEQUE 0.000", "2026-12 LATE 342.000");
        assertThat(child2.get("late").asString()).isEqualTo("684.000");

        JsonNode totals = totals(OWNER_A);
        assertThat(totals.get("late").asString()).isEqualTo("1098.000");
        assertThat(totals.get("lateStudents").asInt()).isEqualTo(2);
        assertThat(totals.get("toCome").asString()).isEqualTo("3732.000");
        assertThat(totals.get("covered").asString()).isEqualTo("700.000");

        // one click on October of child 1
        JsonNode click = ok(click(school.child1, "2026-10", "212.000", TODAY, SECRETARY_A1));
        assertThat(click.get("amount").asString()).isEqualTo("212.000");
        assertThat(click.get("receipt").get("number").asInt()).isEqualTo(2);
        assertThat(cells(click.get("row"))).contains("2026-10 PAID 0.000");
        assertThat(click.get("row").get("late").asString()).isEqualTo("202.000");
        assertThat(click.get("row")).isEqualTo(row(grid(SECRETARY_A1), school.child1));
        assertThat(totals(OWNER_A).get("late").asString()).isEqualTo("886.000");
    }

    // AC-45, AC-58: classes in the order of the catalog, students without a class last, one row after a change of class
    @Test
    void rows_byClassThenName() {
        EnrollmentTestData places = new EnrollmentTestData(fixture);
        UUID b = places.schoolClass(ORG_A, ESTABLISHMENT_A1, school.year, school.level, "1B-B", 30);
        UUID a = places.schoolClass(ORG_A, ESTABLISHMENT_A1, school.year, school.level, "1B-A", 30);
        place(school.child1, b);
        place(school.child2, a);
        UUID none = newStudent("00300", "Omar");

        JsonNode grid = grid(OWNER_A);
        assertThat(elements(grid.get("classes")).stream()
                        .map(item -> item.get("name").asString() + " "
                                + item.get("levelShortCode").asString()))
                .containsExactly("1B-A 1B", "1B-B 1B");
        assertThat(ids(grid)).containsExactly(school.child2, school.child1, none);
        assertThat(row(grid, none).get("schoolClassId").isNull()).isTrue();
        // the filter by class
        JsonNode one = school.get(gridUri(school.year) + "?schoolClassId=" + a, OWNER_A);
        assertThat(ids(one)).containsExactly(school.child2);

        // another class of the same level: all the months in the class of today
        JsonNode enrollment = school.get(EnrollmentTestData.enrollments(school.child1), OWNER_A)
                .get("content")
                .get(0);
        clock.set(TODAY);
        ok(school.api.post(
                EnrollmentTestData.placements(
                        school.child1, UUID.fromString(enrollment.get("id").asString())),
                Map.of(
                        "version",
                        enrollment.get("version").asLong(),
                        "offeredLevelId",
                        school.level,
                        "schoolClassId",
                        a),
                OWNER_A,
                ORG_A));
        JsonNode moved = school.get(gridUri(school.year) + "?schoolClassId=" + a, OWNER_A);
        assertThat(ids(moved)).containsExactlyInAnyOrder(school.child1, school.child2);
        assertThat(row(moved, school.child1).get("cells")).hasSize(10);
        assertThat(school.get(gridUri(school.year) + "?schoolClassId=" + b, OWNER_A)
                        .get("students"))
                .isEmpty();
    }

    // AC-58: one who left stays while something is left for this year
    @Test
    void formerStudent_staysWhileSomethingIsLeft() {
        clock.set(LocalDate.of(2026, 10, 20));
        JsonNode student = school.get(StudentCalls.student(school.child1), OWNER_A);
        ok(school.api.post(
                StudentCalls.student(school.child1) + "/archive",
                Map.of(
                        "version",
                        student.get("version").asLong(),
                        "archivedOn",
                        LocalDate.of(2026, 10, 20),
                        "reason",
                        "LEFT",
                        "paidInstallmentsChoice",
                        "KEEP"),
                OWNER_A,
                ORG_A));

        JsonNode row = row(grid(SECRETARY_A1), school.child1);
        assertThat(row.get("former").asBoolean()).isTrue();
        List<String> due =
                cells(row).stream().filter(cell -> cell.contains("LATE")).toList();
        assertThat(due).hasSize(2);
        for (String cell : due) {
            String[] parts = cell.split(" ");
            ok(click(school.child1, parts[0], parts[2], LocalDate.of(2026, 10, 20), SECRETARY_A1));
        }
        assertThat(ids(grid(SECRETARY_A1))).containsExactly(school.child2);
        // its past payments can still be opened
        assertThat(box(school.child1, "2026-10", SECRETARY_A1).get("payments")).hasSize(1);
    }

    // AC-57: late amounts of an earlier year in one column, without one-click payment
    @Test
    void before_lateOfEarlierYears() {
        clock.set(LocalDate.of(2027, 8, 1));
        UUID next = school.year(ESTABLISHMENT_A1, 2027);
        UUID level = new EnrollmentTestData(fixture).level(ORG_A, ESTABLISHMENT_A1, next, CatalogIds.PRIMARY_2, "2B");
        clock.set(LocalDate.of(2027, 9, 20));
        school.enroll(school.child1, next, level);

        JsonNode grid = school.get(gridUri(next) + "?offeredLevelId=" + level, SECRETARY_A1);
        JsonNode row = row(grid, school.child1);
        assertThat(grid.get("months")).isEmpty();
        assertThat(cells(row)).containsExactly("before LATE 2950.000");
        assertThat(row.get("late").asString()).isEqualTo("2950.000");
        assertThat(ids(grid)).containsExactly(school.child1);
        JsonNode box = ok(school.api.get(boxUri(next, school.child1, "before"), SECRETARY_A1, ORG_A));
        assertThat(box.get("installments")).hasSize(11);
        assertThat(StudentCalls.errors(school.api.post(
                        boxUri(next, school.child1, "before") + "/payments",
                        clickBody("2950.000", LocalDate.of(2027, 9, 20)),
                        OWNER_A,
                        ORG_A)))
                .containsExactly("month:validation.invalid");
        // the table of the ended year still works, its months are not "before"
        JsonNode past = grid(SECRETARY_A1);
        assertThat(past.get("closed").asBoolean()).isTrue();
        assertThat(cells(row(past, school.child1))).hasSize(10);
        ok(click(school.child1, "2026-10", "280.000", LocalDate.of(2027, 9, 20), SECRETARY_A1));
    }

    // ------------------------------------------------------------------------------------- one click

    // AC-47, AC-39: a payment like any other: cash, primary guardian, receipt, cash desk, audit
    @Test
    void click_isARealPayment() {
        JsonNode click = ok(click(school.child2, "2026-10", "342.000", DAY, SECRETARY_A1));
        JsonNode payment = school.get(
                payments(ESTABLISHMENT_A1) + "/" + click.get("paymentId").asString(), OWNER_A);
        assertThat(payment.get("total").asString()).isEqualTo("342.000");
        assertThat(payment.get("means")).hasSize(1);
        assertThat(payment.get("means").get(0).get("method").asString()).isEqualTo("CASH");
        // tuition and canteen
        assertThat(payment.get("means").get(0).get("lines")).hasSize(2);
        assertThat(payment.get("credit").asString()).isEqualTo("0.000");
        assertThat(payment.get("payer").get("firstNameFr").asString()).isEqualTo("Parent");
        assertThat(payment.get("recordedBy").get("userId").asString())
                .isEqualTo(SECRETARY_A1.id().toString());
        assertThat(ok(school.api.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/cash-desk", SECRETARY_A1, ORG_A))
                        .get("payments"))
                .hasSize(1);
        assertThat(Duration.between(
                        Instant.parse(payment.get("recordedAt").asString()),
                        Instant.parse(click.get("undoUntil").asString())))
                .isEqualTo(Duration.ofMinutes(10));
        assertThat(fixture.auditRows("payment.recorded"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("context_id", school.family)
                        .containsEntry("outcome", "ok"));
    }

    // ADR-0027 point 2: two months of the same amount on the same day: two payments, no warning
    @Test
    void click_sameAmountSameDay_noWarning() {
        ok(click(school.child1, "2026-10", "280.000", DAY, SECRETARY_A1));
        ok(click(school.child1, "2026-11", "280.000", DAY, SECRETARY_A1));
        assertThat(school.count("SELECT count(*) FROM payment WHERE one_click AND total = 280"))
                .isEqualTo(2);
    }

    // AC-55: sent twice with the same key; and two users on the same box: one payment, not cancelled
    @RepeatedTest(2)
    void click_twiceOrTwoUsers_onePaymentNotCancelled() {
        Map<String, Object> body = clickBody("280.000", DAY);
        String uri = boxUri(school.year, school.child1, "2026-10") + "/payments";
        List<Supplier<MvcTestResult>> calls = List.of(
                () -> school.api.post(uri, body, SECRETARY_A1, ORG_A),
                () -> school.api.post(uri, body, SECRETARY_A1, ORG_A),
                () -> school.api.post(uri, clickBody("280.000", DAY), DIRECTOR_A1, ORG_A));

        List<MvcTestResult> results = together(calls);

        assertThat(results)
                .allSatisfy(
                        result -> assertThat(result.getResponse().getStatus()).isIn(201, 409));
        assertThat(results).anySatisfy(result -> assertThat(result).hasStatus(HttpStatus.CREATED));
        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM payment WHERE cancelled_at IS NULL"))
                .isEqualTo(1);
        // the second user is told, whatever they saw
        MvcTestResult late = click(school.child1, "2026-10", "280.000", DAY, DIRECTOR_A1);
        assertProblem(late, HttpStatus.CONFLICT, "resource.conflict");
        assertProblem(
                click(school.child1, "2026-10", "0.000", DAY, DIRECTOR_A1), HttpStatus.CONFLICT, "resource.conflict");
        // the key that was used, for another box
        Object used = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT idempotency_key FROM payment")
                .query(UUID.class)
                .single());
        Map<String, Object> other = clickBody("280.000", DAY);
        other.put("idempotencyKey", used);
        assertProblem(
                school.api.post(
                        boxUri(school.year, school.child1, "2026-11") + "/payments", other, SECRETARY_A1, ORG_A),
                HttpStatus.CONFLICT,
                "payment.keyReused");
    }

    // AC-54: a credit is never used silently, nor passed over
    @Test
    void click_familyWithCredit_refused() {
        ok(school.record(school.request(school.family, List.of(cash("50.000")), List.of()), OWNER_A));
        assertThat(row(grid(OWNER_A), school.child1).get("credit").asString()).isEqualTo("50.000");
        assertProblem(
                click(school.child1, "2026-10", "280.000", DAY, SECRETARY_A1),
                HttpStatus.CONFLICT,
                "payment.creditAvailable");
        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
    }

    // AC-48, AC-56: the limits of the date, an amount that changed, an unknown student
    @Test
    void click_refused_nothingSaved() {
        for (LocalDate wrong : List.of(DAY.plusDays(1), DAY.minusDays(8))) {
            assertThat(StudentCalls.errors(click(school.child1, "2026-10", "280.000", wrong, SECRETARY_A1)))
                    .containsExactly("paymentDate:payment.dateNotAllowed");
        }
        assertProblem(
                click(school.child1, "2026-10", "279.000", DAY, SECRETARY_A1),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertProblem(
                click(school.child1, "2026-08", "280.000", DAY, SECRETARY_A1),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertProblem(
                click(UUID.randomUUID(), "2026-10", "280.000", DAY, SECRETARY_A1),
                HttpStatus.NOT_FOUND,
                "student.notFound");
        assertThat(school.count("SELECT count(*) FROM payment")).isZero();
        ok(click(school.child1, "2026-10", "280.000", DAY.minusDays(7), SECRETARY_A1));
    }

    // AC-61 and ADR-0019: 30 clicks in a row by two users: numbers without a gap
    @Test
    void clicks_twoUsersInARow_numbersWithoutGap() {
        List<UUID> students = new ArrayList<>(List.of(school.child1));
        students.add(newStudent("00301", "Omar"));
        students.add(newStudent("00302", "Lina"));
        List<Supplier<MvcTestResult>> first = new ArrayList<>();
        List<Supplier<MvcTestResult>> second = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            UUID student = students.get(i % 3);
            String month = java.time.YearMonth.of(2026, 9).plusMonths(i / 3).toString();
            String left = month.equals("2026-09") ? "430.000" : "280.000";
            boolean secretary = i % 2 == 0;
            (secretary ? first : second)
                    .add(() -> click(student, month, left, DAY, secretary ? SECRETARY_A1 : DIRECTOR_A1));
        }

        List<CompletableFuture<List<MvcTestResult>>> users = Stream.of(first, second)
                .map(calls -> CompletableFuture.supplyAsync(
                        () -> calls.stream().map(Supplier::get).toList()))
                .toList();
        List<MvcTestResult> results =
                users.stream().flatMap(user -> user.join().stream()).toList();

        assertThat(results.stream()
                        .map(result -> ok(result).get("receipt").get("number").asInt())
                        .sorted())
                .containsExactlyElementsOf(IntStream.rangeClosed(1, 30).boxed().toList());
        assertThat(school.count("SELECT last_number FROM receipt_counter")).isEqualTo(30);
    }

    // ------------------------------------------------------------------------------------- undo

    // AC-52: the person who clicked, 9 min 59 s; the receipt keeps its number, the box takes back its state
    @Test
    void undo_ownClick_beforeTenMinutes() {
        Instant start = Instant.parse("2026-09-20T09:00:00Z");
        clock.set(start);
        JsonNode click = ok(click(school.child1, "2026-10", "280.000", DAY, SECRETARY_A1));
        clock.set(start.plusSeconds(599));

        JsonNode cancelled = ok(undo(click, SECRETARY_A1));

        assertThat(cancelled.get("status").asString()).isEqualTo("CANCELLED");
        assertThat(cancelled.get("cancellation").get("samePerson").asBoolean()).isTrue();
        assertThat(cancelled.get("cancellation").get("reason").asString()).isEqualTo("Erreur de saisie");
        assertThat(cancelled.get("receipt").get("number"))
                .isEqualTo(click.get("receipt").get("number"));
        assertThat(cells(row(grid(SECRETARY_A1), school.child1))).contains("2026-10 UPCOMING 280.000");
        assertThat(fixture.auditRows("payment.cancelled"))
                .singleElement()
                .satisfies(row -> assertThat(row).containsEntry("context_id", school.family));
        // twice
        assertProblem(undo(click, SECRETARY_A1), HttpStatus.CONFLICT, "payment.undoNotAllowed");
        // and paid again: a new number
        assertThat(ok(click(school.child1, "2026-10", "280.000", DAY, SECRETARY_A1))
                        .get("receipt")
                        .get("number")
                        .asInt())
                .isEqualTo(2);
    }

    // AC-56: the answer of a click was lost, the click was undone since: its key never answers "paid" again
    @Test
    void click_keyOfUndoneClick_conflict() {
        Map<String, Object> body = clickBody("280.000", DAY);
        String uri = boxUri(school.year, school.child1, "2026-10") + "/payments";
        ok(undo(ok(school.api.post(uri, body, SECRETARY_A1, ORG_A)), SECRETARY_A1));

        assertProblem(school.api.post(uri, body, SECRETARY_A1, ORG_A), HttpStatus.CONFLICT, "resource.conflict");
        assertThat(school.count("SELECT count(*) FROM payment WHERE cancelled_at IS NULL"))
                .isZero();
    }

    // AC-53: a correction made credit of a part of the click, and this credit pays another month since
    @Test
    void undo_creditOfTheClickUsedSince_notAllowed() {
        JsonNode click = ok(click(school.child1, "2026-10", "280.000", DAY, SECRETARY_A1));
        JsonNode october =
                box(school.child1, "2026-10", OWNER_A).get("installments").get(0);
        long version = school.count(
                "SELECT version FROM installment WHERE id = ?::uuid",
                october.get("id").asString());
        ok(school.api.post(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/installments/"
                        + october.get("id").asString() + "/corrections",
                Map.of("version", version, "amount", "200.000", "reason", "Test"),
                OWNER_A,
                ORG_A));
        JsonNode november =
                box(school.child1, "2026-11", OWNER_A).get("installments").get(0);
        ok(school.useCredit(UUID.randomUUID(), List.of(PaymentSchool.line(november, "80.000")), SECRETARY_A1));

        long now = school.count("SELECT version FROM payment");
        assertProblem(
                school.api.post(
                        payments(ESTABLISHMENT_A1) + "/"
                                + click.get("paymentId").asString() + "/undo",
                        Map.of("version", now, "reason", "Erreur de saisie"),
                        SECRETARY_A1,
                        ORG_A),
                HttpStatus.CONFLICT,
                "payment.undoNotAllowed");
        assertThat(school.count("SELECT count(*) FROM payment WHERE cancelled_at IS NULL"))
                .isEqualTo(1);
    }

    // AC-52: undone while the PDF waits for the receipt: the paper says "Annulé", it is not a valid original
    @Test
    void print_whileUndone_cancelledPaper() {
        JsonNode click = ok(click(school.child1, "2026-10", "280.000", DAY, SECRETARY_A1));
        Supplier<Integer> print = () -> {
            MvcTestResult pdf = school.api.post(
                    payments(ESTABLISHMENT_A1) + "/" + click.get("paymentId").asString() + "/receipt-prints",
                    Map.of("language", "fr"),
                    SECRETARY_A1,
                    ORG_A);
            assertThat(pdf).hasStatusOk();
            return pdf.getResponse().getContentAsByteArray().length;
        };
        String closed = "UPDATE receipt SET first_opened_at = NULL, first_opened_by = NULL";
        int valid = print.get();
        school.update(closed);

        CompletableFuture<Integer> waiting = fixture.asOwner(() -> {
            fixture.owner().sql("SELECT id FROM receipt FOR UPDATE").query().listOfRows();
            CompletableFuture<Integer> running = CompletableFuture.supplyAsync(print);
            awaitLock();
            fixture.owner()
                    .sql("UPDATE payment SET cancelled_at = now(), cancelled_on = CURRENT_DATE,"
                            + " cancelled_by = recorded_by, cancel_reason = 'Erreur de saisie'")
                    .update();
            fixture.owner()
                    .sql("UPDATE payment_allocation SET released_at = now(), release_reason = 'PAYMENT_CANCELLED',"
                            + " released_by = (SELECT recorded_by FROM payment)")
                    .update();
            return running;
        });
        int raced = waiting.join();
        school.update(closed);
        int cancelled = print.get();

        // the mark across the page makes another size
        assertThat(Math.abs(cancelled - valid)).isGreaterThan(50);
        assertThat(raced).isCloseTo(cancelled, within(10));
    }

    private void awaitLock() {
        for (int i = 0; i < 600; i++) {
            long waiting = fixture.owner()
                    .sql("SELECT count(*) FROM pg_locks WHERE NOT granted")
                    .query(Long.class)
                    .single();
            if (waiting > 0) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
        throw new AssertionError("Not waiting for the receipt");
    }

    // AC-52, ADR-0027 point 3: too late, another person, after the PDF, not a click; then only cancelPayment
    @Test
    void undo_notAllowed() {
        Instant start = Instant.parse("2026-09-20T09:00:00Z");
        clock.set(start);
        JsonNode click = ok(click(school.child1, "2026-10", "280.000", DAY, SECRETARY_A1));
        for (TestUser other : List.of(OWNER_A, DIRECTOR_A1, ACCOUNTANT_A1)) {
            assertProblem(undo(click, other), HttpStatus.CONFLICT, "payment.undoNotAllowed");
        }
        clock.set(start.plusSeconds(600));
        assertProblem(undo(click, SECRETARY_A1), HttpStatus.CONFLICT, "payment.undoNotAllowed");
        clock.set(start);
        String uri = payments(ESTABLISHMENT_A1) + "/" + click.get("paymentId").asString();
        assertThat(box(school.child1, "2026-10", SECRETARY_A1)
                        .get("payments")
                        .get(0)
                        .get("undoUntil")
                        .isNull())
                .isFalse();
        assertThat(school.api.post(uri + "/receipt-prints", Map.of("language", "fr"), SECRETARY_A1, ORG_A))
                .hasStatusOk();
        assertProblem(undo(click, SECRETARY_A1), HttpStatus.CONFLICT, "payment.undoNotAllowed");
        assertThat(box(school.child1, "2026-10", SECRETARY_A1)
                        .get("payments")
                        .get(0)
                        .get("undoUntil")
                        .isNull())
                .isTrue();

        JsonNode typed = ok(school.record(school.request(List.of(cash("10.000"))), SECRETARY_A1));
        assertProblem(
                school.api.post(
                        payments(ESTABLISHMENT_A1) + "/" + typed.get("id").asString() + "/undo",
                        Map.of("version", 0, "reason", "x"),
                        SECRETARY_A1,
                        ORG_A),
                HttpStatus.CONFLICT,
                "payment.undoNotAllowed");
        // the director cancels, as before
        ok(school.api.post(
                uri + "/cancel",
                Map.of("version", click.get("paymentVersion").asLong(), "reason", "Erreur de saisie"),
                DIRECTOR_A1,
                ORG_A));
    }

    // ------------------------------------------------------------------------------------- one box

    // AC-51, AC-53: what paid the box, with the other months of the same cheque
    @Test
    void box_paymentsAndTheirRights() {
        JsonNode payment = example();
        JsonNode october = box(school.child1, "2026-10", SECRETARY_A1);
        assertThat(october.get("installments")).hasSize(1);
        assertThat(october.get("cell").get("left").asString()).isEqualTo("212.000");
        assertThat(elements(october.get("payments")).stream()
                        .map(item -> item.get("means").get("method").asString() + " "
                                + item.get("means").get("status") + " "
                                + item.get("amountHere").asString() + " " + item.get("onlyThisMonth")))
                .containsExactly("CASH null 68.000 false", "CHEQUE \"REJECTED\" 0.000 false");
        assertThat(october.get("payments")
                        .get(1)
                        .get("means")
                        .get("rejectionReason")
                        .asString())
                .isEqualTo("NOT_ENOUGH_MONEY");
        assertThat(october.get("payments").get(1).get("means").get("allowedActions"))
                .isEmpty();
        assertThat(october.get("payments").get(1).get("canCancel").asBoolean()).isFalse();

        JsonNode covered =
                box(school.child2, "2026-11", DIRECTOR_A1).get("payments").get(0);
        assertThat(covered.get("amountHere").asString()).isEqualTo("342.000");
        // it also pays other months
        assertThat(covered.get("means").get("lines").size()).isGreaterThan(2);
        assertThat(covered.get("canCancel").asBoolean()).isTrue();
        assertThat(covered.get("undoUntil").isNull()).isTrue();
        assertThat(covered.get("paymentVersion"))
                .isEqualTo(school.payment(payment).get("version"));

        JsonNode click = ok(click(school.child1, "2027-01", "280.000", TODAY, SECRETARY_A1));
        JsonNode own =
                box(school.child1, "2027-01", SECRETARY_A1).get("payments").get(0);
        assertThat(own.get("onlyThisMonth").asBoolean()).isTrue();
        assertThat(own.get("undoUntil")).isEqualTo(click.get("undoUntil"));
        assertThat(box(school.child1, "2027-01", OWNER_A)
                        .get("payments")
                        .get(0)
                        .get("undoUntil")
                        .isNull())
                .isTrue();
        ok(undo(click, SECRETARY_A1));
        // a cancelled payment is not on the box any more
        assertThat(box(school.child1, "2027-01", SECRETARY_A1).get("payments")).isEmpty();
        // nothing charged
        assertThat(box(school.child1, "2026-08", SECRETARY_A1)
                        .get("cell")
                        .get("label")
                        .isNull())
                .isTrue();
        assertThat(school.api.get(boxUri(school.year, school.child1, "2026-13"), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.BAD_REQUEST);
    }

    // ------------------------------------------------------------------------------------- access

    // AC-31, AC-37: totals for the OWNER; a filter is required; a level of another year
    @Test
    void rolesAndFilters() {
        for (TestUser user : List.of(DIRECTOR_A1, ACCOUNTANT_A1, SECRETARY_A1, TEACHER_A)) {
            assertProblem(
                    school.api.get(gridUri(school.year) + "/totals?offeredLevelId=" + school.level, user, ORG_A),
                    HttpStatus.FORBIDDEN,
                    "auth.forbidden");
        }
        assertProblem(
                school.api.get(gridUri(school.year) + "?offeredLevelId=" + school.level, TEACHER_A, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertThat(StudentCalls.errors(school.api.get(gridUri(school.year), OWNER_A, ORG_A)))
                .containsExactly("offeredLevelId:validation.required");
        assertProblem(
                school.api.get(gridUri(school.year) + "?offeredLevelId=" + UUID.randomUUID(), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "offeredLevel.notFound");
        assertProblem(
                school.api.get(gridUri(school.year) + "?schoolClassId=" + UUID.randomUUID(), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "class.notFound");
        assertThat(grid(DIRECTOR_A1).propertyNames())
                .containsExactlyInAnyOrder(
                        "academicYearId",
                        "academicYearLabel",
                        "closed",
                        "months",
                        "currentMonth",
                        "earliestPaymentDate",
                        "classes",
                        "students");
        assertThat(grid(DIRECTOR_A1).toString()).doesNotContain("+216", "phone", "birthDate");
    }

    // AC-38
    @Test
    void otherOrganizationOrSchool_nothing() {
        JsonNode click = ok(click(school.child1, "2026-10", "280.000", DAY, OWNER_A));
        for (Object[] who : List.of(
                new Object[] {ESTABLISHMENT_A2, OWNER_A, ORG_A}, new Object[] {ESTABLISHMENT_B1, OWNER_B, ORG_B})) {
            UUID establishment = (UUID) who[0];
            TestUser user = (TestUser) who[1];
            UUID tenant = (UUID) who[2];
            String grid = ApiCalls.year(establishment, school.year) + "/payment-grid";
            String box = grid + "/students/" + school.child1 + "/months/2026-11";
            for (String uri : List.of(
                    grid + "?offeredLevelId=" + school.level, grid + "/totals?offeredLevelId=" + school.level, box)) {
                assertProblem(school.api.get(uri, user, tenant), HttpStatus.NOT_FOUND, "academicYear.notFound");
            }
            assertProblem(
                    school.api.post(box + "/payments", clickBody("280.000", DAY), user, tenant),
                    HttpStatus.NOT_FOUND,
                    "academicYear.notFound");
            assertProblem(
                    school.api.post(
                            payments(establishment) + "/"
                                    + click.get("paymentId").asString() + "/undo",
                            Map.of("version", 0, "reason", "x"),
                            user,
                            tenant),
                    HttpStatus.NOT_FOUND,
                    "payment.notFound");
        }
        // a year of B with a student of A
        UUID yearB = UUID.randomUUID();
        school.update(
                "INSERT INTO academic_year (id, tenant_id, establishment_id, label, start_date, end_date)"
                        + " VALUES (?, ?, ?, '2026-2027', DATE '2026-09-15', DATE '2027-06-30')",
                yearB,
                ORG_B,
                ESTABLISHMENT_B1);
        String box =
                ApiCalls.year(ESTABLISHMENT_B1, yearB) + "/payment-grid/students/" + school.child1 + "/months/2026-11";
        assertProblem(school.api.get(box, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "student.notFound");
        assertProblem(
                school.api.post(box + "/payments", clickBody("280.000", DAY), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "student.notFound");
        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
    }

    // AC-43
    @Test
    void suspendedOrganization_readsAndChangesNothing() {
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");
        assertThat(grid(SECRETARY_A1).get("students")).hasSize(2);
        assertThat(click(school.child1, "2026-10", "280.000", DAY, OWNER_A)).hasStatus(HttpStatus.FORBIDDEN);
        assertThat(school.count("SELECT count(*) FROM payment")).isZero();
    }

    // AC-39
    @Test
    void auditAndLogs_noPersonalData(CapturedOutput output) {
        school.update(
                "UPDATE installment SET amount = 281.123, corrected = true WHERE id = ?",
                school.installment(school.child1, "TUITION", "2026-10"));
        JsonNode click = ok(click(school.child1, "2026-10", "281.123", DAY, SECRETARY_A1));
        click(school.child1, "2026-10", "281.123", DAY, SECRETARY_A1);
        ok(undo(click, SECRETARY_A1));
        undo(click, SECRETARY_A1);
        String rows = fixture.auditRows().toString();
        for (String value : List.of("281.123", "Erreur de saisie", "Meriem", "مريم", "Ben Salah", "Testeur")) {
            assertThat(rows).doesNotContain(value);
            assertThat(output.getAll()).doesNotContain(value);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    /** Cheque A rejected on 8 October, cheque B still in the drawer; today is 23 December. */
    private JsonNode example() {
        JsonNode payment = school.paid(exampleMeans());
        clock.set(LocalDate.of(2026, 10, 8));
        ok(school.status(payment, 1, "reject", LocalDate.of(2026, 10, 8), OWNER_A));
        clock.set(TODAY);
        return payment;
    }

    private UUID newStudent(String matricule, String name) {
        UUID student = school.child(school.family(), matricule, name, "عمر");
        school.enroll(student, school.year, school.level);
        return student;
    }

    private void place(UUID student, UUID schoolClass) {
        school.update(
                "UPDATE enrollment_placement SET school_class_id = ? WHERE enrollment_id ="
                        + " (SELECT id FROM enrollment WHERE student_id = ?)",
                schoolClass,
                student);
    }

    private static String gridUri(UUID year) {
        return ApiCalls.year(ESTABLISHMENT_A1, year) + "/payment-grid";
    }

    private static String boxUri(UUID year, UUID student, String month) {
        return gridUri(year) + "/students/" + student + "/months/" + month;
    }

    private JsonNode grid(TestUser user) {
        return school.get(gridUri(school.year) + "?offeredLevelId=" + school.level, user);
    }

    private JsonNode totals(TestUser user) {
        return school.get(gridUri(school.year) + "/totals?offeredLevelId=" + school.level, user);
    }

    private JsonNode box(UUID student, String month, TestUser user) {
        return school.get(boxUri(school.year, student, month), user);
    }

    private static Map<String, Object> clickBody(String left, LocalDate date) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("idempotencyKey", UUID.randomUUID());
        body.put("left", left);
        body.put("paymentDate", date);
        return body;
    }

    private MvcTestResult click(UUID student, String month, String left, LocalDate date, TestUser user) {
        return school.api.post(boxUri(school.year, student, month) + "/payments", clickBody(left, date), user, ORG_A);
    }

    private MvcTestResult undo(JsonNode click, TestUser user) {
        return school.api.post(
                payments(ESTABLISHMENT_A1) + "/" + click.get("paymentId").asString() + "/undo",
                Map.of("version", click.get("paymentVersion").asLong(), "reason", "Erreur de saisie"),
                user,
                ORG_A);
    }

    private static List<MvcTestResult> together(List<Supplier<MvcTestResult>> calls) {
        List<CompletableFuture<MvcTestResult>> running =
                calls.stream().map(CompletableFuture::supplyAsync).toList();
        return running.stream().map(CompletableFuture::join).toList();
    }

    private static JsonNode row(JsonNode grid, UUID student) {
        return elements(grid.get("students")).stream()
                .filter(item -> item.get("student").get("id").asString().equals(student.toString()))
                .findFirst()
                .orElseThrow();
    }

    private static List<UUID> ids(JsonNode grid) {
        return elements(grid.get("students")).stream()
                .map(item -> UUID.fromString(item.get("student").get("id").asString()))
                .toList();
    }

    /** {@code 2026-10 LATE 212.000}, each with its sums right. */
    private static List<String> cells(JsonNode row) {
        return elements(row.get("cells")).stream()
                .map(cell -> {
                    assertThat(new BigDecimal(cell.get("paid").asString())
                                    .add(new BigDecimal(cell.get("covered").asString()))
                                    .add(new BigDecimal(cell.get("left").asString())))
                            .isEqualByComparingTo(cell.get("total").asString());
                    return cell.get("month").asString() + " "
                            + cell.get("label").asString() + " "
                            + cell.get("left").asString();
                })
                .toList();
    }
}
