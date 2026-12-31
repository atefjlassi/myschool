package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.OpeningSchool;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-106, "the same sums everywhere" (business rules 1 to 3, AC-4, AC-30): the table, the late list, the totals and the
 * account of the family after 500 random actions. Opening balances are among them (F-110): entered, changed, removed,
 * and what is shown before is what is saved. The seed is in the failure message.
 */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class TrackingSumsIT {

    private static final int ACTIONS = 500;

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;
    private LocalDate today;

    @Test
    void tableListTotalsAndAccounts_afterRandomActions_sameSums() {
        school = new PaymentSchool(fixture, mvc, clock).open();
        today = PaymentSchool.DAY;
        UUID other = school.family();
        school.enroll(school.child(other, "00300", "Omar", "عمر"), school.year, school.level);
        List<UUID> families = List.of(school.family, other);
        long seed = System.nanoTime();
        Random random = new Random(seed);
        List<JsonNode> payments = new ArrayList<>();
        int done = 0;
        for (int i = 0; i < ACTIONS; i++) {
            if (i % 40 == 39) {
                today = today.plusDays(random.nextInt(25));
                clock.set(today);
            }
            if (act(random, families, payments, i)) {
                done++;
            }
            if (i % 5 == 0 || i == ACTIONS - 1) {
                assertSameSums(families, "seed " + seed + ", action " + i);
            }
        }
        // most of them did something
        assertThat(done).as("seed " + seed).isGreaterThan(ACTIONS / 3);
    }

    /** False when the action was refused: it changes nothing then. */
    private boolean act(Random random, List<UUID> families, List<JsonNode> payments, int i) {
        UUID family = families.get(random.nextInt(families.size()));
        JsonNode payment = payments.isEmpty() ? null : payments.get(random.nextInt(payments.size()));
        MvcTestResult result = switch (random.nextInt(12)) {
            case 0, 1, 2 -> click(random);
            case 10, 11 -> openingBalance(random);
            case 3 ->
                school.record(
                        school.request(ESTABLISHMENT_A1, family, List.of(cash(1 + random.nextInt(400) + ".250"))),
                        OWNER_A);
            case 4, 5 ->
                school.record(
                        school.request(
                                ESTABLISHMENT_A1,
                                family,
                                List.of(cheque(
                                        1 + random.nextInt(900) + ".125",
                                        "N" + i,
                                        today.plusDays(random.nextInt(60) - 20).toString()))),
                        OWNER_A);
            default ->
                payment == null
                        ? null
                        : switch (random.nextInt(6)) {
                            case 0 -> school.cancel(payment, OWNER_A);
                            case 1 -> school.status(payment, 0, "clear", today, OWNER_A);
                            case 2, 3 -> school.status(payment, 0, "reject", today, OWNER_A);
                            case 4 -> school.status(payment, 0, "put-back", null, OWNER_A);
                            default -> batch(payment);
                        };
        };
        if (result == null) {
            return false;
        }
        int status = result.getResponse().getStatus();
        assertThat(status).isIn(200, 201, 409);
        if (status == 201) {
            JsonNode body = ok(result);
            payments.add(
                    body.has("means")
                            ? body
                            : school.get(
                                    PaymentSchool.payments(ESTABLISHMENT_A1) + "/"
                                            + body.get("paymentId").asString(),
                                    OWNER_A));
        }
        return status != 409;
    }

    private MvcTestResult openingBalance(Random random) {
        String uri = ApiCalls.establishment(ESTABLISHMENT_A1) + "/opening-balance";
        List<JsonNode> students =
                elements(school.get(uri + "s?withoutClass=true", OWNER_A).get("students"));
        JsonNode student = students.get(random.nextInt(students.size()));
        UUID id = UUID.fromString(student.get("student").get("id").asString());
        String kind = random.nextInt(4) == 0 ? null : random.nextBoolean() ? "OWED" : "PAID_AHEAD";
        Map<String, Object> row = OpeningSchool.row(
                id,
                student.get("version").isNull() ? null : student.get("version").asLong(),
                kind,
                kind == null ? null : 1 + random.nextInt(900) + ".375");
        JsonNode before = ok(school.api.post(uri + "-effects", Map.of("rows", List.of(row)), OWNER_A, ORG_A));
        MvcTestResult saved =
                school.api.put(uri + "s", Map.of("source", "MANUAL", "rows", List.of(row)), OWNER_A, ORG_A);
        if (saved.getResponse().getStatus() == 200 && "PAID_AHEAD".equals(kind)) {
            JsonNode after = elements(
                            school.get(uri + "s?withoutClass=true", OWNER_A).get("students"))
                    .stream()
                    .filter(item -> item.get("student").get("id").asString().equals(id.toString()))
                    .findFirst()
                    .orElseThrow();
            // the credit of a debt that ends belongs to the family, not to this money
            assertThat(after.get("effect").get("months"))
                    .isEqualTo(before.get(0).get("months"));
        }
        return saved;
    }

    private MvcTestResult click(Random random) {
        List<JsonNode> students = elements(grid().get("students"));
        JsonNode student = students.get(random.nextInt(students.size()));
        List<JsonNode> open = elements(student.get("cells")).stream()
                .filter(cell -> number(cell, "left").signum() > 0)
                .filter(cell -> !cell.get("month").asString().equals("before"))
                .toList();
        if (open.isEmpty()) {
            return null;
        }
        JsonNode cell = open.get(random.nextInt(open.size()));
        return school.api.post(
                gridUri() + "/students/" + student.get("student").get("id").asString() + "/months/"
                        + cell.get("month").asString() + "/payments",
                Map.of(
                        "idempotencyKey",
                        UUID.randomUUID(),
                        "left",
                        cell.get("left").asString(),
                        "paymentDate",
                        today),
                OWNER_A,
                ORG_A);
    }

    private MvcTestResult batch(JsonNode payment) {
        JsonNode now = school.payment(payment);
        return school.api.post(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/cheque-deposits",
                Map.of(
                        "date",
                        today,
                        "cheques",
                        List.of(Map.of(
                                "id",
                                now.get("means").get(0).get("id").asString(),
                                "version",
                                now.get("version").asLong()))),
                OWNER_A,
                ORG_A);
    }

    private void assertSameSums(List<UUID> families, String as) {
        JsonNode grid = grid();
        Map<String, BigDecimal> late = new HashMap<>();
        BigDecimal lateBefore = BigDecimal.ZERO;
        BigDecimal toCome = BigDecimal.ZERO;
        BigDecimal covered = BigDecimal.ZERO;
        BigDecimal paid = BigDecimal.ZERO;
        BigDecimal charged = BigDecimal.ZERO;
        for (JsonNode row : grid.get("students")) {
            late.merge(row.get("familyId").asString(), number(row, "late"), BigDecimal::add);
            for (JsonNode cell : row.get("cells")) {
                if (cell.get("month").asString().equals("before")) {
                    lateBefore = lateBefore.add(number(cell, "left"));
                    continue;
                }
                covered = covered.add(number(cell, "covered"));
                paid = paid.add(number(cell, "paid"));
                charged = charged.add(number(cell, "total"));
                toCome = toCome.add(number(cell, "left"));
            }
        }
        BigDecimal allLate = late.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal lateOfYear = allLate.subtract(lateBefore);
        toCome = toCome.subtract(lateOfYear);

        Map<String, JsonNode> lines = new HashMap<>();
        for (JsonNode line : school.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/late-families", OWNER_A)
                .get("content")) {
            lines.put(line.get("family").get("id").asString(), line);
        }
        for (UUID family : families) {
            JsonNode account = school.get(PaymentSchool.account(ESTABLISHMENT_A1, family), OWNER_A);
            BigDecimal lateOfAccount = elements(account.get("installments")).stream()
                    .filter(item -> item.get("label").asString().equals("LATE"))
                    .map(item -> number(item, "left"))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            JsonNode line = lines.get(family.toString());
            assertThat(late.get(family.toString())).as(as).isEqualByComparingTo(lateOfAccount);
            assertThat(line == null ? BigDecimal.ZERO : number(line, "late"))
                    .as(as)
                    .isEqualByComparingTo(lateOfAccount);
            if (line != null) {
                assertThat(number(line, "late").add(number(line, "toCome")))
                        .as(as)
                        .isEqualByComparingTo(number(account.get("balance"), "left"));
                assertThat(number(line, "credit"))
                        .as(as)
                        .isEqualByComparingTo(number(account.get("balance"), "credit"));
            }
        }
        JsonNode totals = school.get(ApiCalls.establishment(ESTABLISHMENT_A1) + "/money-totals", OWNER_A);
        JsonNode year = totals.get("year");
        JsonNode ofGrid = school.get(gridUri() + "/totals?offeredLevelId=" + school.level, OWNER_A);
        for (BigDecimal other : List.of(number(totals, "late"), number(ofGrid, "late"))) {
            assertThat(other).as(as).isEqualByComparingTo(allLate);
        }
        for (BigDecimal other : List.of(number(totals, "toCome"), number(year, "toCome"), number(ofGrid, "toCome"))) {
            assertThat(other).as(as).isEqualByComparingTo(toCome);
        }
        assertThat(number(year, "late")).as(as).isEqualByComparingTo(lateOfYear);
        assertThat(number(totals, "lateOfEarlierYears")).as(as).isEqualByComparingTo(lateBefore);
        assertThat(number(year, "paid")).as(as).isEqualByComparingTo(paid);
        assertThat(number(year, "covered")).as(as).isEqualByComparingTo(covered);
        assertThat(number(ofGrid, "covered")).as(as).isEqualByComparingTo(covered);
        assertThat(number(year, "charged")).as(as).isEqualByComparingTo(charged);
        assertThat(paid.add(covered).add(lateOfYear).add(toCome)).as(as).isEqualByComparingTo(charged);
    }

    private JsonNode grid() {
        return school.get(gridUri() + "?offeredLevelId=" + school.level, OWNER_A);
    }

    private String gridUri() {
        return ApiCalls.year(ESTABLISHMENT_A1, school.year) + "/payment-grid";
    }

    private static BigDecimal number(JsonNode node, String field) {
        return new BigDecimal(node.get(field).asString());
    }
}
