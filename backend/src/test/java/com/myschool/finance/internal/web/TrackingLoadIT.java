package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-106 AC-44, AC-61: 1,500 students, more than 15,000 installments, 750 cheques. */
@Slf4j
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class TrackingLoadIT {

    private static final int STUDENTS = 1_500;
    private static final int LEVEL = 200;
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;

    @Test
    void lists_wholeSchool_underTwoSeconds_andClickUnderOne() {
        school = new PaymentSchool(fixture, mvc, clock).open();
        copy();
        clock.set(TODAY);
        assertThat(school.count("SELECT count(*) FROM installment WHERE status = 'ACTIVE'"))
                .isGreaterThan(15_000);
        String base = ApiCalls.establishment(ESTABLISHMENT_A1);
        String grid = ApiCalls.year(ESTABLISHMENT_A1, school.year) + "/payment-grid";

        Map<String, String> reads = Map.of(
                "late families", base + "/late-families?size=25",
                "late families, last page", base + "/late-families?size=100&page=14&sort=lateSince,asc",
                "cheques", base + "/cheques?group=TO_DEPOSIT&size=100",
                "overview", base + "/money-overview",
                "totals", base + "/money-totals?q=meriem",
                "table of a level", grid + "?offeredLevelId=" + school.level);
        reads.forEach((name, uri) -> assertThat(fastest(() -> ok(school.api.get(uri, OWNER_A, ORG_A)), name))
                .as(name)
                .isLessThan(Duration.ofSeconds(2)));

        assertThat(school.get(base + "/late-families", OWNER_A)
                        .get("page")
                        .get("totalElements")
                        .asInt())
                .isGreaterThan(STUDENTS - 10);
        List<JsonNode> students = elements(
                school.get(grid + "?offeredLevelId=" + school.level, OWNER_A).get("students"));
        assertThat(students).hasSizeGreaterThanOrEqualTo(LEVEL);
        List<JsonNode> clicked = students.stream()
                .filter(row -> row.get("cells").get(9).get("label").asString().equals("UPCOMING"))
                .limit(3)
                .toList();
        Duration click = IntStream.range(0, clicked.size())
                .mapToObj(i -> time(
                        () -> ok(school.api.post(
                                grid + "/students/"
                                        + clicked.get(i)
                                                .get("student")
                                                .get("id")
                                                .asString() + "/months/2027-06/payments",
                                Map.of("idempotencyKey", UUID.randomUUID(), "left", "280.000", "paymentDate", TODAY),
                                OWNER_A,
                                ORG_A)),
                        "click"))
                .min(Duration::compareTo)
                .orElseThrow();
        assertThat(click).isLessThan(Duration.ofSeconds(1));
    }

    /** The best of three: the first one compiles and fills the caches, another program may slow one down. */
    private static Duration fastest(Runnable call, String name) {
        return Stream.generate(() -> time(call, name))
                .limit(3)
                .min(Duration::compareTo)
                .orElseThrow();
    }

    private static Duration time(Runnable call, String name) {
        long start = System.nanoTime();
        call.run();
        Duration duration = Duration.ofNanos(System.nanoTime() - start);
        log.info("{}: {} ms", name, duration.toMillis());
        return duration;
    }

    /** Copies child 1 of the example, with its family, fees and a cheque for one in two; 200 stay in its level. */
    private void copy() {
        JsonNode payment = school.paid(List.of(cheque("300.000", "77", "2026-10-05")));
        String paymentId = payment.get("id").asString();
        String student = school.child1.toString();
        String all = "generate_series(1, " + STUDENTS + ") n";
        String odd = "generate_series(1, " + STUDENTS + ", 2) n";
        // one statement: a family needs its primary guardian at the commit
        school.update("WITH families AS ("
                + insert("family", all, "'id', md5('f' || n)::uuid", "t.id = '" + school.family + "'") + ") "
                + insert(
                        "guardian",
                        all,
                        "'id', md5('g' || n)::uuid, 'family_id', md5('f' || n)::uuid, 'phone', '+2165' || lpad(n::text, 7, '0')",
                        "t.family_id = '" + school.family + "' AND t.is_primary"));
        copy(
                "student",
                all,
                "'id', md5('s' || n)::uuid, 'family_id', md5('f' || n)::uuid, 'matricule', 'L' || n",
                "t.id = '" + student + "'");
        copy(
                "enrollment",
                all,
                "'id', md5('e' || n)::uuid, 'student_id', md5('s' || n)::uuid",
                "t.student_id = '" + student + "'");
        copy(
                "enrollment_placement",
                all,
                "'id', md5('p' || n)::uuid, 'enrollment_id', md5('e' || n)::uuid, 'offered_level_id',"
                        + " CASE WHEN n <= " + LEVEL + " THEN t.offered_level_id ELSE '" + school.level2 + "' END",
                "t.enrollment_id = (SELECT id FROM enrollment WHERE student_id = '" + student + "')");
        copy(
                "installment",
                all,
                "'id', md5('i' || n || t.id)::uuid, 'student_id', md5('s' || n)::uuid",
                "t.student_id = '" + student + "'");
        // one statement: the sums of a payment and its receipt are checked at the commit
        school.update("WITH pay AS ("
                + insert(
                        "payment",
                        odd,
                        "'id', md5('y' || n)::uuid, 'family_id', md5('f' || n)::uuid,"
                                + " 'idempotency_key', md5('k' || n)::uuid",
                        "t.id = '" + paymentId + "'")
                + "), means AS ("
                + insert(
                        "payment_means",
                        odd,
                        "'id', md5('m' || n)::uuid, 'payment_id', md5('y' || n)::uuid," + " 'number', 'C' || n",
                        "t.payment_id = '" + paymentId + "'")
                + "), receipts AS ("
                + insert(
                        "receipt",
                        odd,
                        "'id', md5('r' || n)::uuid, 'payment_id', md5('y' || n)::uuid," + " 'number', n + 1000",
                        "t.payment_id = '" + paymentId + "'")
                + ") "
                + insert(
                        "payment_allocation",
                        odd,
                        "'id', md5('a' || n)::uuid, 'payment_means_id', md5('m' || n)::uuid, 'student_id', md5('s' || n)::uuid,"
                                + " 'amount', 150, 'installment_id', (SELECT md5('i' || n || i.id)::uuid FROM installment i"
                                + " JOIN fee f ON f.id = i.fee_id WHERE i.student_id = '" + student
                                + "' AND f.kind = 'REGISTRATION')",
                        "t.id = (SELECT id FROM payment_allocation WHERE payment_means_id = (SELECT id FROM payment_means"
                                + " WHERE payment_id = '" + paymentId + "') ORDER BY id LIMIT 1)"));
        school.update("UPDATE receipt_counter SET last_number = 5000");
        for (String table : List.of("installment", "payment_allocation", "payment", "payment_means", "student")) {
            school.update("ANALYZE " + table);
        }
    }

    private void copy(String table, String numbers, String changes, String which) {
        school.update(insert(table, numbers, changes, which));
    }

    /** Rows of the table again, with some columns changed. */
    private static String insert(String table, String numbers, String changes, String which) {
        return "INSERT INTO " + table + " SELECT (jsonb_populate_record(t, jsonb_build_object(" + changes
                + "))).* FROM " + table + " t, " + numbers + " WHERE " + which;
    }
}
