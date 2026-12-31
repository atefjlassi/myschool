package com.myschool.testsupport;

import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;

import com.myschool.testsupport.TenantFixture.TestUser;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-110: the school of the spec's example. It starts with MySchool in January 2027: tuition 280.000 per month until
 * June, no discount. Family X has child 1 and child 2, family Y has child 3. Invented people.
 */
public final class OpeningSchool {

    public static final LocalDate DAY = LocalDate.of(2027, 1, 4);

    public final PaymentSchool school;
    private final EnrollmentTestData data;
    private final SettableClock clock;

    public UUID familyX;
    public UUID familyY;
    public UUID child1;
    public UUID child2;
    public UUID child3;
    /** Of the three children. */
    public UUID schoolClass;

    public OpeningSchool(TenantFixture fixture, MockMvcTester mvc, SettableClock clock) {
        this.school = new PaymentSchool(fixture, mvc, clock);
        this.data = new EnrollmentTestData(fixture);
        this.clock = clock;
    }

    /** Active since {@link #DAY}. */
    public OpeningSchool open() {
        draft();
        school.activate();
        return this;
    }

    /** The clock is on {@link #DAY}. The first month billed is still September. */
    public OpeningSchool draftFromSeptember() {
        school.openEmpty();
        String plan = PaymentSchool.planUri(ESTABLISHMENT_A1, school.year);
        ok(school.api.put(
                plan + "/discount-rules",
                Map.of(
                        "version",
                        version(plan),
                        "rules",
                        Map.of("sibling", List.of(), "siblingFeeIds", List.of(), "staffFeeIds", List.of())),
                OWNER_A,
                ORG_A));
        schoolClass = data.schoolClass(ORG_A, ESTABLISHMENT_A1, school.year, school.level, "1B1", null);
        familyX = school.family();
        familyY = school.family();
        child1 = school.child(familyX, "001", "Meriem", "مريم");
        child2 = school.child(familyX, "002", "Yassine", "ياسين");
        child3 = school.child(familyY, "003", "Omar", "عمر");
        school.family = familyX;
        school.guardian = school.primaryGuardian(familyX);
        Stream.of(child1, child2, child3).forEach(child -> enrolled(child, schoolClass));
        clock.set(DAY);
        return this;
    }

    public OpeningSchool draft() {
        draftFromSeptember();
        billFrom("2027-01");
        return this;
    }

    public void billFrom(String month) {
        String plan = PaymentSchool.planUri(ESTABLISHMENT_A1, school.year);
        ok(school.api.patch(plan, Map.of("version", version(plan), "billingStartMonth", month), OWNER_A, ORG_A));
    }

    /** Since September. */
    public void enrolled(UUID student, @Nullable UUID classId) {
        data.enrolled(ORG_A, student, ESTABLISHMENT_A1, school.year, school.level, classId, PaymentSchool.OPENING);
    }

    private long version(String plan) {
        return school.get(plan, OWNER_A).get("version").asLong();
    }

    // ------------------------------------------------------------------------------------- balances

    public static final String URI = ApiCalls.establishment(ESTABLISHMENT_A1) + "/opening-balances";
    public static final String EFFECTS = ApiCalls.establishment(ESTABLISHMENT_A1) + "/opening-balance-effects";
    public static final String CHANGES = ApiCalls.establishment(ESTABLISHMENT_A1) + "/opening-balance-changes";

    public static Map<String, Object> owed(UUID student, String amount) {
        return row(student, null, "OWED", amount);
    }

    public static Map<String, Object> ahead(UUID student, String amount) {
        return row(student, null, "PAID_AHEAD", amount);
    }

    public static Map<String, Object> row(
            UUID student, @Nullable Long version, @Nullable String kind, @Nullable String amount) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("studentId", student);
        row.put("version", version);
        row.put("kind", kind);
        row.put("amount", amount);
        return row;
    }

    @SafeVarargs
    public final MvcTestResult save(TestUser user, Map<String, Object>... rows) {
        return school.api.put(URI, Map.of("source", "MANUAL", "rows", List.of(rows)), user, ORG_A);
    }

    /** As it should be: with the version of now. {@code kind} null removes. */
    public MvcTestResult change(UUID student, @Nullable String kind, @Nullable String amount) {
        JsonNode version = of(student).get("version");
        return save(OWNER_A, row(student, version.isNull() ? null : version.asLong(), kind, amount));
    }

    /** The line of a student on the page of the class. */
    public JsonNode of(UUID student) {
        return Stream.of("?schoolClassId=" + schoolClass, "?withoutClass=true")
                .flatMap(filter ->
                        PaymentSchool.elements(school.get(URI + filter, OWNER_A).get("students")).stream())
                .filter(row -> row.get("student").get("id").asString().equals(student.toString()))
                .findFirst()
                .orElseThrow();
    }

    public JsonNode effect(Map<String, Object> row) {
        return ok(school.api.post(EFFECTS, Map.of("rows", List.of(row)), OWNER_A, ORG_A))
                .get(0);
    }

    /** {@code 2027-01 280.000 settled}. */
    public static List<String> months(JsonNode effect) {
        return PaymentSchool.elements(effect.get("months")).stream()
                .map(item -> item.get("month").asString() + " "
                        + item.get("amount").asString() + (item.get("settled").asBoolean() ? " settled" : ""))
                .toList();
    }
}
