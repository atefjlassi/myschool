package com.myschool.student.internal.web;

import static com.myschool.testsupport.StudentCalls.STUDENTS;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/**
 * F-102 design 3.3 / 14 risk 7 [VERIFY]: light performance check of the student search without a trigram
 * index, at 5 000 students in one organization. Measures the whole MockMvc call (JWT, security, SQL, JSON);
 * the budget is generous (design target: 100 ms p95 for the query) so the check is stable on a busy build
 * machine; the measured p95 is printed (timings only).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentSearchPerfIT {

    static final int STUDENTS_COUNT = 5_000;
    static final long P95_BUDGET_MS = 500;

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        fixture.asOwner(() -> {
            fixture.owner()
                    .sql("INSERT INTO family (id, tenant_id) SELECT uuidv7(), ? FROM generate_series(1, ?)")
                    .params(ORG_A, STUDENTS_COUNT / 2)
                    .update();
            fixture.owner()
                    .sql("INSERT INTO guardian (tenant_id, family_id, last_name_fr, first_name_fr, relationship, phone,"
                            + " is_primary, search_text, sort_key_fr, name_norm_version)"
                            + " SELECT f.tenant_id, f.id, 'Parent', 'Perf', 'MOTHER',"
                            + " '+2162' || lpad((row_number() OVER ())::text, 7, '0'), true, ' parent perf ',"
                            + " 'parent perf', 1 FROM family f WHERE f.tenant_id = ?")
                    .param(ORG_A)
                    .update();
            fixture.owner()
                    .sql("INSERT INTO student (tenant_id, family_id, establishment_id, matricule, last_name_fr,"
                            + " first_name_fr, status, search_text, sort_key_fr, name_key_fr, name_norm_version)"
                            + " SELECT f.tenant_id, f.id, CASE WHEN n % 2 = 0 THEN ?::uuid ELSE ?::uuid END,"
                            + " 'P' || lpad(((row_number() OVER ()))::text, 6, '0'), 'Nom' || (n % 97),"
                            + " 'Prenom' || n, 'ACTIVE', ' nom' || (n % 97) || ' prenom' || n || ' ',"
                            + " 'nom' || (n % 97) || ' prenom' || n, 'nom' || (n % 97) || '|prenom' || n, 1"
                            + " FROM family f CROSS JOIN generate_series(1, 2) AS n WHERE f.tenant_id = ?")
                    .params(ESTABLISHMENT_A1, ESTABLISHMENT_A2, ORG_A)
                    .update();
            enroll(ESTABLISHMENT_A1);
            enroll(ESTABLISHMENT_A2);
            fixture.owner().sql("ANALYZE enrollment").update();
            fixture.owner().sql("ANALYZE enrollment_placement").update();
            fixture.owner().sql("ANALYZE student").update();
            fixture.owner().sql("ANALYZE guardian").update();
            return null;
        });
    }

    /** F-103: every student enrolled this year, one in ten without a class. */
    private void enroll(UUID establishment) {
        EnrollmentTestData school = new EnrollmentTestData(fixture);
        UUID year = school.runningYear(ORG_A, establishment);
        UUID level = school.level(ORG_A, establishment, year, CatalogIds.PRIMARY_1, "1B");
        UUID schoolClass = school.schoolClass(ORG_A, establishment, year, level, "1B1", null);
        school.update(
                "INSERT INTO enrollment (tenant_id, student_id, establishment_id, academic_year_id, enrolled_on)"
                        + " SELECT tenant_id, id, establishment_id, ?, ? FROM student WHERE establishment_id = ?",
                year,
                EnrollmentTestData.YEAR_START,
                establishment);
        school.update(
                "INSERT INTO enrollment_placement (tenant_id, enrollment_id, academic_year_id, offered_level_id,"
                        + " school_class_id, from_date) SELECT tenant_id, id, academic_year_id, ?,"
                        + " CASE WHEN row_number() OVER () % 10 = 0 THEN NULL ELSE ?::uuid END, enrolled_on"
                        + " FROM enrollment WHERE academic_year_id = ?",
                level, schoolClass, year);
    }

    @Test
    void search_5000Students_p95WithinBudget() {
        List<String> queries = List.of(
                "",
                "?q=nom4",
                "?q=" + URLEncoder.encode("prenom 2", StandardCharsets.UTF_8),
                "?q=P0012",
                "?q=0001234",
                "?enrollment=WITHOUT_CLASS",
                "?enrollment=NOT_ENROLLED",
                "?catalogLevel=" + CatalogIds.PRIMARY_1);
        // warm up
        for (String query : queries) {
            assertThat(calls.api().get(STUDENTS + query, OWNER_A, ORG_A)).hasStatus(HttpStatus.OK);
        }
        List<Long> timings = new ArrayList<>();
        for (int round = 0; round < 8; round++) {
            for (String query : queries) {
                for (var user : List.of(OWNER_A, SECRETARY_A1)) {
                    long start = System.nanoTime();
                    assertThat(calls.api().get(STUDENTS + query, user, ORG_A)).hasStatus(HttpStatus.OK);
                    timings.add((System.nanoTime() - start) / 1_000_000);
                }
            }
        }
        Collections.sort(timings);
        long p95 = timings.get((int) Math.ceil(timings.size() * 0.95) - 1);
        System.out.println("StudentSearchPerfIT p95_ms=" + p95 + " median_ms=" + timings.get(timings.size() / 2));

        assertThat(p95).isLessThan(P95_BUDGET_MS);
        assertThat(calls.get(STUDENTS, OWNER_A, ORG_A)
                        .get("page")
                        .get("totalElements")
                        .asLong())
                .isEqualTo(STUDENTS_COUNT);
    }
}
