package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.cheque;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.student.PersonNames;
import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StatementCounter;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** "À vérifier", a page of every type (F-104 AC-30): what it says, and how many statements it needs. */
@TenantIsolationTest
@Import({SettableClock.Configuration.class, StatementCounter.Configuration.class})
@RequiredArgsConstructor
class FeeReviewListIT {

    private static final int STUDENTS = 20;
    private static final Pattern UUIDS =
            Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    private static final Path GOLDEN = Path.of("src/test/resources/finance/fee-reviews.json");
    /** What the test got, to compare. */
    private static final Path ACTUAL = Path.of("target/fee-reviews.json");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;
    private final StatementCounter statements;

    private PaymentSchool school;
    private final List<UUID> students = new ArrayList<>();

    /** Two children in each family, half of them in a class. */
    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).openEmpty();
        EnrollmentTestData data = new EnrollmentTestData(fixture);
        UUID schoolClass = data.schoolClass(ORG_A, ESTABLISHMENT_A1, school.year, school.level, "1B A", null);
        students.clear();
        UUID family = null;
        for (int i = 0; i < STUDENTS; i++) {
            family = i % 2 == 0 ? school.family() : family;
            UUID student = school.child(family, "%05d".formatted(200 + i), "Enfant" + (char) ('A' + i), "طفل");
            data.enrolled(
                    ORG_A,
                    student,
                    ESTABLISHMENT_A1,
                    school.year,
                    school.level,
                    i % 2 == 0 ? schoolClass : null,
                    PaymentSchool.OPENING);
            students.add(student);
        }
        school.activate();
        clock.set(LocalDate.of(2026, 11, 20));
    }

    @Test
    void list_everyType_statementsDoNotGrowWithTheLines() {
        Map<Type, List<Long>> counts = new HashMap<>();
        for (Type type : Type.values()) {
            students.forEach(student -> review(type, student));
            // the rights of the caller are read once
            page(0, 1);
            counts.put(type, List.of(statementsFor(2), statementsFor(STUDENTS)));
            school.update("DELETE FROM fee_review");
        }

        assertThat(counts)
                .allSatisfy((type, both) ->
                        assertThat(both.getLast()).as("%s: %s", type, both).isLessThanOrEqualTo(both.getFirst()));
        assertThat(counts.values())
                .allSatisfy(both -> assertThat(both.getLast()).isLessThan(45));
    }

    // Recorded with the version that read each line by itself. Ids are replaced by their rank in the answer.
    @Test
    void list_everyType_sameAnswerToTheByte() throws Exception {
        List<UUID> reviews = everyKind();

        String actual = normalized(page(0, 50).toString());

        Files.createDirectories(ACTUAL.getParent());
        Files.writeString(ACTUAL, actual, StandardCharsets.UTF_8);
        assertThat(actual).isEqualTo(Files.readString(GOLDEN, StandardCharsets.UTF_8));
        // a line says the same alone and in a page
        List<JsonNode> all = elements(page(0, 50).get("content"));
        assertThat(all)
                .extracting(item -> item.get("id").asString())
                .containsExactlyElementsOf(reviews.stream().map(UUID::toString).toList());
        for (int i = 0; i < all.size(); i++) {
            assertThat(page(i, 1).get("content").get(0)).isEqualTo(all.get(i));
        }
        // F-104 AC-42: the line of the other school is not for this director
        assertThat(elements(school.get("/api/v1/fee-reviews?size=50", DIRECTOR_A1)
                                .get("content"))
                        .stream()
                        .map(item -> item.get("establishment").get("id").asString())
                        .collect(Collectors.toSet()))
                .containsExactly(ESTABLISHMENT_A1.toString());
    }

    // ---------------------------------------------------------------------------------- helpers

    /** Every type twice, and what makes a line different: money, a correction, gone, moved, another school. */
    private List<UUID> everyKind() {
        List<UUID> reviews = new ArrayList<>();
        int next = 0;
        for (Type type : Type.values()) {
            reviews.add(review(type, students.get(next++)));
            reviews.add(review(type, students.get(next++)));
        }
        // money on the months of one family, a part by cheque; one amount corrected
        UUID paying = students.get(8);
        UUID family = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT family_id FROM student WHERE id = ?")
                .param(paying)
                .query(UUID.class)
                .single());
        school.paid(family, List.of(cash("900.000"), cheque("622.000", "1", "2026-12-05")));
        school.update(
                "INSERT INTO installment_correction (tenant_id, installment_id, amount_before, amount_after, reason,"
                        + " created_at, created_by) VALUES (?, ?, 300, 280, 'Test', TIMESTAMPTZ '2026-10-02 08:00Z', ?)",
                ORG_A,
                school.installment(students.get(9), "TUITION", "2026-10"),
                OWNER_A.id());
        // left for another school; and a student whose enrollment is gone (F-105 AC-31)
        UUID moved = students.get(14);
        school.update("UPDATE student SET establishment_id = ? WHERE id = ?", ESTABLISHMENT_A2, moved);
        UUID gone = students.get(15);
        school.update("UPDATE student_fee_file SET ended_on = DATE '2026-09-20' WHERE student_id = ?", gone);
        school.update(
                "DELETE FROM enrollment_placement WHERE enrollment_id IN (SELECT id FROM enrollment WHERE student_id"
                        + " = ?)",
                gone);
        school.update("DELETE FROM enrollment WHERE student_id = ?", gone);
        reviews.add(inAnotherSchool());
        return reviews;
    }

    private UUID inAnotherSchool() {
        clock.set(PaymentSchool.OPENING);
        UUID year = school.year(ESTABLISHMENT_A2, 2026);
        EnrollmentTestData data = new EnrollmentTestData(fixture);
        UUID level = data.level(ORG_A, ESTABLISHMENT_A2, year, CatalogIds.PREPARATORY_7, "7B");
        school.plan(ESTABLISHMENT_A2, year, level);
        UUID student = school.child(
                school.family(), ESTABLISHMENT_A2, "00300", new PersonNames("Trabelsi", "Ines", null, null));
        data.enrolled(ORG_A, student, ESTABLISHMENT_A2, year, level, null, PaymentSchool.OPENING);
        school.activate(ESTABLISHMENT_A2, year);
        clock.set(LocalDate.of(2026, 11, 20));
        return review(Type.PAID_AFTER_DEPARTURE, student, ESTABLISHMENT_A2, year, null);
    }

    private UUID review(Type type, UUID student) {
        return review(type, student, ESTABLISHMENT_A1, school.year, type.newLevel() ? school.level2 : null);
    }

    private int order;

    /** An open line; about three months of tuition, or about a discount. */
    private UUID review(Type type, UUID student, UUID establishment, UUID year, @Nullable UUID level) {
        UUID discount = null;
        if (List.of(Type.SIBLING_LEFT, Type.FAMILY_CHANGED, Type.STAFF_MARK_REMOVED)
                .contains(type)) {
            discount = UUID.randomUUID();
            boolean individual = type == Type.FAMILY_CHANGED;
            // the second child of a family has the sibling discount since the activation
            school.update(
                    "DELETE FROM student_discount WHERE student_fee_file_id IN (SELECT id FROM student_fee_file"
                            + " WHERE student_id = ?)",
                    student);
            school.update(
                    "INSERT INTO student_discount (id, tenant_id, student_fee_file_id, academic_year_id, type, fee_id,"
                            + " rate, from_month, reason) SELECT ?, f.tenant_id, f.id, f.academic_year_id, ?,"
                            + " CASE WHEN ? THEN (SELECT id FROM fee WHERE fee_plan_id = f.fee_plan_id"
                            + " AND kind = 'TUITION') END, CASE WHEN ? THEN 25 END, DATE '2026-10-01',"
                            + " CASE WHEN ? THEN 'Accord' END FROM student_fee_file f WHERE f.student_id = ?"
                            + " AND f.academic_year_id = ?",
                    discount,
                    individual ? "INDIVIDUAL" : type == Type.SIBLING_LEFT ? "SIBLING" : "STAFF",
                    individual,
                    individual,
                    individual,
                    student,
                    year);
        }
        UUID id = UUID.randomUUID();
        school.update(
                "INSERT INTO fee_review (id, tenant_id, student_id, establishment_id, academic_year_id, type,"
                        + " student_discount_id, installment_ids, offered_level_id, event_date, created_at, created_by)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN ARRAY(SELECT i.id FROM installment i JOIN fee"
                        + " f ON f.id = i.fee_id WHERE i.student_id = ? AND f.kind = 'TUITION' AND i.period_key BETWEEN"
                        + " '2026-10' AND '2026-12') ELSE '{}' END, ?, DATE '2026-09-20',"
                        + " TIMESTAMPTZ '2026-10-01 08:00Z' + ? * INTERVAL '1 minute', ?)",
                id,
                ORG_A,
                student,
                establishment,
                year,
                type.name(),
                discount,
                type.amounts(),
                student,
                level,
                order++,
                order % 3 == 0 ? null : order % 3 == 1 ? OWNER_A.id() : SECRETARY_A1.id());
        return id;
    }

    private long statementsFor(int size) {
        return statements.during(() -> {
            JsonNode page = page(0, size);
            assertThat(page.get("content")).hasSize(size);
            return page;
        });
    }

    private JsonNode page(int page, int size) {
        return school.get("/api/v1/fee-reviews?page=" + page + "&size=" + size, OWNER_A);
    }

    private static String normalized(String json) {
        Map<String, String> ranks = new HashMap<>();
        return UUIDS.matcher(json)
                .replaceAll(match -> ranks.computeIfAbsent(match.group(), id -> "id-" + (ranks.size() + 1)));
    }
}
