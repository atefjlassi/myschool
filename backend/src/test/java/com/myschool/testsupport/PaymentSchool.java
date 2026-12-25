package com.myschool.testsupport;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.student.PersonNames;
import com.myschool.testsupport.TenantFixture.TestUser;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.jspecify.annotations.Nullable;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-105: the school of the spec's example. Year 2026-2027, registration 150, tuition 280 (10 % less for the second
 * child), canteen 90; child 2 has the canteen from October. The year costs 6 430.000. Invented people. Set the clock
 * inside the year before calling {@link #open}.
 */
public final class PaymentSchool {

    public static final LocalDate OPENING = LocalDate.of(2026, 9, 15);
    /** The day of the payment of the example. */
    public static final LocalDate DAY = LocalDate.of(2026, 9, 20);

    private static final YearMonth FIRST = YearMonth.of(2026, 9);
    private static final YearMonth LAST = YearMonth.of(2027, 6);

    private final TenantFixture fixture;
    private final SettableClock clock;
    private final EnrollmentTestData school;
    private final StudentTestData students;
    public final ApiCalls api;

    public UUID year;
    public UUID level;
    /** Cheaper: tuition 200. */
    public UUID level2;

    /** Tuition 100, once {@link #thirdLevel} was called. */
    public @Nullable UUID level3;

    public UUID canteen;
    public UUID family;
    public UUID guardian;
    public UUID child1;
    public UUID child2;

    public PaymentSchool(TenantFixture fixture, MockMvcTester mvc, SettableClock clock) {
        this.fixture = fixture;
        this.clock = clock;
        this.api = new ApiCalls(mvc, fixture);
        this.school = new EnrollmentTestData(fixture);
        this.students = new StudentTestData(fixture);
    }

    /** Resets the database, opens the school with its active plan, and moves the clock to {@link #DAY}. */
    public PaymentSchool open() {
        openEmpty();
        family = students.family(ORG_A);
        guardian = students.primaryGuardian(family);
        child1 = child(family, "00131", "Meriem", "مريم");
        child2 = child(family, "00132", "Yassine", "ياسين");
        enrolled(child1, LocalDate.of(2026, 9, 15));
        enrolled(child2, LocalDate.of(2026, 9, 15));
        activate();
        subscribe(YearMonth.of(2026, 10), child2);
        clock.set(DAY);
        return this;
    }

    /** The same school with its plan ready, still a draft, and nobody in it. */
    public PaymentSchool openEmpty() {
        fixture.reset();
        fixture.withEstablishments();
        clock.set(OPENING);
        year = year(ESTABLISHMENT_A1, 2026);
        level = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_1, "1B");
        level2 = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_2, "2B");
        canteen = UUID.randomUUID();
        update(
                "INSERT INTO school_service (id, tenant_id, establishment_id, type, name_fr, name_ar) VALUES (?, ?, ?,"
                        + " 'CANTEEN', 'Cantine', 'مطعم')",
                canteen,
                ORG_A,
                ESTABLISHMENT_A1);
        plan(ESTABLISHMENT_A1, year, level);
        return this;
    }

    /** From 15/09 to 30/06. */
    public UUID year(UUID establishmentId, int first) {
        UUID id = UUID.randomUUID();
        update(
                "INSERT INTO academic_year (id, tenant_id, establishment_id, label, start_date, end_date)"
                        + " VALUES (?, ?, ?, ?, ?, ?)",
                id,
                ORG_A,
                establishmentId,
                first + "-" + (first + 1),
                LocalDate.of(first, 9, 15),
                LocalDate.of(first + 1, 6, 30));
        return id;
    }

    // ------------------------------------------------------------------------------------- fees

    public static String planUri(UUID establishmentId, UUID yearId) {
        return ApiCalls.year(establishmentId, yearId) + "/fee-plan";
    }

    /** A draft with the prices of the example. */
    public void plan(UUID establishmentId, UUID yearId, UUID levelId) {
        String uri = planUri(establishmentId, yearId);
        ok(api.post(uri, Map.of(), OWNER_A, ORG_A));
        price(establishmentId, yearId, levelId, "REGISTRATION", "150.000", null);
        price(establishmentId, yearId, levelId, "TUITION", "280.000", null);
        if (establishmentId.equals(ESTABLISHMENT_A1)) {
            price(establishmentId, yearId, levelId, "SERVICE", "90.000", null);
        }
        JsonNode plan = get(uri, OWNER_A);
        ok(api.put(
                uri + "/discount-rules",
                Map.of(
                        "version",
                        plan.get("version").asLong(),
                        "rules",
                        Map.of(
                                "sibling",
                                List.of(Map.of("childRank", 2, "rate", "10")),
                                "siblingFeeIds",
                                List.of(fee(plan, "TUITION").get("id").asString()),
                                "staffFeeIds",
                                List.of())),
                OWNER_A,
                ORG_A));
    }

    public MvcTestResult changePrice(String kind, String amount, YearMonth from) {
        return replaceFee(ESTABLISHMENT_A1, year, level, kind, amount, from);
    }

    /** A third level, with a tuition price from October in the active plan. */
    public UUID thirdLevel() {
        level3 = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_3, "3B");
        ok(changePrice("TUITION", "280.000", YearMonth.of(2026, 10)));
        return level3;
    }

    public void price(UUID establishmentId, UUID yearId, UUID levelId, String kind, String amount) {
        price(establishmentId, yearId, levelId, kind, amount, null);
    }

    private void price(
            UUID establishmentId, UUID yearId, UUID levelId, String kind, String amount, @Nullable YearMonth from) {
        ok(replaceFee(establishmentId, yearId, levelId, kind, amount, from));
    }

    private MvcTestResult replaceFee(
            UUID establishmentId, UUID yearId, UUID levelId, String kind, String amount, @Nullable YearMonth from) {
        String uri = planUri(establishmentId, yearId);
        JsonNode plan = get(uri, OWNER_A);
        JsonNode fee = fee(plan, kind);
        List<Map<String, String>> periods = elements(fee.get("periods")).stream()
                .map(period -> Map.of("key", period.get("key").asString()))
                .toList();
        if (kind.equals("SERVICE")) {
            periods = Stream.iterate(FIRST, m -> !m.isAfter(LAST), m -> m.plusMonths(1))
                    .map(month -> Map.of("key", month.toString()))
                    .toList();
        }
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("kind", kind);
        input.put("nameFr", fee.get("nameFr").asString());
        input.put(
                "nameAr", fee.get("nameAr").isNull() ? null : fee.get("nameAr").asString());
        if (kind.equals("SERVICE")) {
            input.put("schoolServiceId", fee.get("schoolServiceId").asString());
        }
        input.put("rhythm", kind.equals("SERVICE") ? "MONTH" : fee.get("rhythm").asString());
        input.put("periods", periods);
        List<Map<String, Object>> prices = new ArrayList<>();
        prices.add(Map.of("offeredLevelId", levelId, "amount", amount));
        if (levelId.equals(level)) {
            prices.add(Map.of("offeredLevelId", level2, "amount", kind.equals("TUITION") ? "200.000" : amount));
        }
        if (level3 != null && levelId.equals(level)) {
            prices.add(Map.of("offeredLevelId", level3, "amount", kind.equals("TUITION") ? "100.000" : amount));
        }
        input.put("prices", prices);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("version", plan.get("version").asLong());
        body.put("fee", input);
        if (from != null) {
            body.put("fromMonth", from.toString());
        }
        return api.put(uri + "/fees/" + fee.get("id").asString(), body, OWNER_A, ORG_A);
    }

    public void activate() {
        activate(ESTABLISHMENT_A1, year);
    }

    public void activate(UUID establishmentId, UUID yearId) {
        String uri = planUri(establishmentId, yearId);
        ok(api.post(
                uri + "/activate",
                Map.of("version", get(uri, OWNER_A).get("version").asLong(), "lateStudents", "BILLING_START"),
                OWNER_A,
                ORG_A));
    }

    public void subscribe(YearMonth from, UUID student) {
        ok(api.post(
                ApiCalls.year(ESTABLISHMENT_A1, year) + "/school-services/" + canteen + "/subscriptions",
                Map.of("studentIds", List.of(student), "fromMonth", from.toString()),
                OWNER_A,
                ORG_A));
    }

    // ------------------------------------------------------------------------------------- people

    public UUID family() {
        return students.family(ORG_A);
    }

    public UUID primaryGuardian(UUID familyId) {
        return students.primaryGuardian(familyId);
    }

    public UUID child(UUID familyId, String matricule, String firstFr, String firstAr) {
        return child(familyId, ESTABLISHMENT_A1, matricule, new PersonNames("Ben Salah", firstFr, "بن صالح", firstAr));
    }

    public UUID child(UUID familyId, UUID establishmentId, String matricule, PersonNames names) {
        return students.student(
                ORG_A, familyId, establishmentId, matricule, "ACTIVE", names, LocalDate.of(2016, 3, 14));
    }

    /** Before the activation: their fees come with it. */
    public void enrolled(UUID student, LocalDate from) {
        school.enrolled(ORG_A, student, ESTABLISHMENT_A1, year, level, null, from);
    }

    /** Through the API: charged at once when the plan is active. */
    public void enroll(UUID student, UUID yearId, UUID levelId) {
        ok(api.post(
                EnrollmentTestData.enrollments(student),
                Map.of("academicYearId", yearId, "offeredLevelId", levelId),
                OWNER_A,
                ORG_A));
    }

    // ------------------------------------------------------------------------------------- payments

    public static String payments(UUID establishmentId) {
        return ApiCalls.establishment(establishmentId) + "/payments";
    }

    public static String accounts(UUID establishmentId) {
        return ApiCalls.establishment(establishmentId) + "/family-accounts";
    }

    public static String account(UUID establishmentId, UUID familyId) {
        return accounts(establishmentId) + "/" + familyId;
    }

    public JsonNode account(TestUser user) {
        return get(account(ESTABLISHMENT_A1, family), user);
    }

    public static Map<String, Object> cash(String amount) {
        return means("CASH", amount, null, null, null);
    }

    public static Map<String, Object> cheque(String amount, String number, String date) {
        return means("CHEQUE", amount, "BIAT", number, date);
    }

    public static Map<String, Object> bill(String amount, String date) {
        return means("BILL_OF_EXCHANGE", amount, null, null, date);
    }

    public static Map<String, Object> transfer(String amount, String reference, String date) {
        return means("TRANSFER", amount, null, reference, date);
    }

    public static Map<String, Object> means(
            String method, String amount, @Nullable String bank, @Nullable String number, @Nullable String date) {
        Map<String, Object> means = new LinkedHashMap<>();
        means.put("method", method);
        means.put("amount", amount);
        means.put("bank", bank);
        means.put("number", number);
        means.put("date", date);
        return means;
    }

    /** The means of the example on 20 September: 2 222.000. */
    public static List<Map<String, Object>> exampleMeans() {
        return List.of(
                cash("900.000"),
                cheque("622.000", "1204581", "2026-10-05"),
                cheque("700.000", "1204582", "2026-11-05"));
    }

    public MvcTestResult propose(UUID establishmentId, UUID familyId, List<Map<String, Object>> means, TestUser user) {
        return api.post(
                account(establishmentId, familyId) + "/sharing-proposals",
                Map.of("means", forProposal(means)),
                user,
                ORG_A);
    }

    /** Bank, number and holder are not sent. */
    public static List<Map<String, Object>> forProposal(List<Map<String, Object>> means) {
        return means.stream()
                .map(item -> {
                    Map<String, Object> copy = new LinkedHashMap<>(item);
                    copy.keySet().retainAll(List.of("method", "amount", "date"));
                    return copy;
                })
                .toList();
    }

    /** A payment of the family of the example that accepts the proposal, dated today. */
    public Map<String, Object> request(List<Map<String, Object>> means) {
        return request(ESTABLISHMENT_A1, family, means);
    }

    public Map<String, Object> request(UUID establishmentId, UUID familyId, List<Map<String, Object>> means) {
        JsonNode proposal = ok(propose(establishmentId, familyId, means, OWNER_A));
        return request(familyId, means, sharing(proposal));
    }

    public Map<String, Object> request(
            UUID familyId, List<Map<String, Object>> means, List<Map<String, Object>> sharing) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("idempotencyKey", UUID.randomUUID());
        body.put("familyId", familyId);
        body.put("payerGuardianId", primaryGuardian(familyId));
        body.put("paymentDate", LocalDate.now(clock.withZone(java.time.ZoneId.of("Africa/Tunis"))));
        body.put("means", means);
        body.put("sharing", sharing);
        return body;
    }

    /** What the user saw: the lines of a proposal with what was left. */
    public static List<Map<String, Object>> sharing(JsonNode proposal) {
        return elements(proposal.get("lines")).stream()
                .map(line -> line(line.get("installment"), line.get("amount").asString()))
                .toList();
    }

    public static Map<String, Object> line(JsonNode installment, String amount) {
        return line(
                installment.get("id").asString(),
                amount,
                installment.get("left").asString());
    }

    public static Map<String, Object> line(String installmentId, String amount, String left) {
        return Map.of("installmentId", installmentId, "amount", amount, "left", left);
    }

    public MvcTestResult record(Map<String, Object> request, TestUser user) {
        return api.post(payments(ESTABLISHMENT_A1), request, user, ORG_A);
    }

    /** Records with the proposal, as OWNER; the payment. */
    public JsonNode paid(List<Map<String, Object>> means) {
        return ok(record(request(means), OWNER_A));
    }

    public JsonNode paid(UUID familyId, List<Map<String, Object>> means) {
        return ok(record(request(ESTABLISHMENT_A1, familyId, means), OWNER_A));
    }

    public MvcTestResult useCredit(UUID key, List<Map<String, Object>> sharing, TestUser user) {
        return api.post(
                account(ESTABLISHMENT_A1, family) + "/credit-uses",
                Map.of("idempotencyKey", key, "sharing", sharing),
                user,
                ORG_A);
    }

    /** The payment as it is now. */
    public JsonNode payment(JsonNode payment) {
        return get(uri(payment), OWNER_A);
    }

    private static String uri(JsonNode payment) {
        return payments(ESTABLISHMENT_A1) + "/" + payment.get("id").asString();
    }

    /** On the payment as it is now: its version changes with every action. */
    public MvcTestResult cancel(JsonNode payment, TestUser user) {
        return api.post(
                uri(payment) + "/cancel",
                Map.of("version", version(payment(payment)), "reason", "Motif secret"),
                user,
                ORG_A);
    }

    /** {@code clear}, {@code reject}, {@code return} or {@code put-back}, on the means number {@code index}. */
    public MvcTestResult status(JsonNode payment, int index, String action, LocalDate date, TestUser user) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("version", version(payment(payment)));
        if (!action.equals("put-back")) {
            body.put("date", date);
        }
        if (action.equals("reject")) {
            body.put("reason", "NOT_ENOUGH_MONEY");
        } else if (action.equals("return")) {
            body.put("reason", "Motif secret");
        }
        String means = payment.get("means").get(index).get("id").asString();
        return api.post(uri(payment) + "/means/" + means + "/" + action, body, user, ORG_A);
    }

    private static long version(JsonNode node) {
        return node.get("version").asLong();
    }

    public MvcTestResult undoUse(String creditUseId, TestUser user) {
        return api.post(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/credit-uses/" + creditUseId + "/undo", null, user, ORG_A);
    }

    public Map<String, Object> refundRequest(String amount, String method) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("idempotencyKey", UUID.randomUUID());
        body.put("amount", amount);
        body.put("method", method);
        body.put("refundDate", LocalDate.now(clock.withZone(java.time.ZoneId.of("Africa/Tunis"))));
        body.put("reason", "Motif secret");
        return body;
    }

    public MvcTestResult refund(Map<String, Object> request, TestUser user) {
        return api.post(account(ESTABLISHMENT_A1, family) + "/refunds", request, user, ORG_A);
    }

    public MvcTestResult cancelRefund(JsonNode refund, TestUser user) {
        return api.post(
                ApiCalls.establishment(ESTABLISHMENT_A1) + "/refunds/"
                        + refund.get("id").asString() + "/cancel",
                Map.of("version", version(refund), "reason", "Motif secret"),
                user,
                ORG_A);
    }

    public MvcTestResult effect(Map<String, Object> request, TestUser user) {
        return api.post(ApiCalls.establishment(ESTABLISHMENT_A1) + "/payment-effects", request, user, ORG_A);
    }

    // ------------------------------------------------------------------------------------- database

    /** As the owner role, without RLS. */
    public void update(String sql, @Nullable Object... params) {
        school.update(sql, params);
    }

    public long count(String sql, Object... params) {
        return school.count(sql, params);
    }

    public BigDecimal amount(String sql, Object... params) {
        return fixture.asOwner(() -> fixture.owner()
                .sql(sql)
                .params(List.of(params))
                .query(BigDecimal.class)
                .single());
    }

    /** The active installment of a student. */
    public UUID installment(UUID student, String kind, String periodKey) {
        return fixture.asOwner(() -> fixture.owner()
                .sql(
                        "SELECT i.id FROM installment i JOIN fee f ON f.id = i.fee_id WHERE i.student_id = ? AND f.kind = ?"
                                + " AND i.period_key = ? AND i.status = 'ACTIVE'")
                .params(student, kind, periodKey)
                .query(UUID.class)
                .single());
    }

    // ------------------------------------------------------------------------------------- json

    public JsonNode get(String uri, TestUser user) {
        return ok(api.get(uri, user, ORG_A));
    }

    public static JsonNode ok(MvcTestResult result) {
        int status = result.getResponse().getStatus();
        assertThat(status).as(() -> status + " " + Json.body(result)).isBetween(200, 201);
        return Json.body(result);
    }

    public static List<JsonNode> elements(JsonNode array) {
        return new ArrayList<>(StreamSupport.stream(array.spliterator(), false).toList());
    }

    private static JsonNode fee(JsonNode plan, String kind) {
        return elements(plan.get("fees")).stream()
                .filter(fee -> fee.get("kind").asString().equals(kind))
                .findFirst()
                .orElseThrow();
    }
}
