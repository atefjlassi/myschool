package com.myschool.academic;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.platform.Cycle;
import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-101 AC-11 / AC-12 / design 2: catalog release 1 content and the read-only catalog endpoint. */
@TenantIsolationTest
@RequiredArgsConstructor
class CatalogSeedIT {

    private static final String CATALOG = "/api/v1/catalog/cycles";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // Design 2.2: 4 cycles, 16 levels, 10 sections, 18 level-section pairs
    @Test
    void seed_release1_counts() {
        assertThat(count("catalog_release")).isEqualTo(3);
        assertThat(count("catalog_cycle")).isEqualTo(4);
        assertThat(count("catalog_level")).isEqualTo(16);
        assertThat(count("catalog_section")).isEqualTo(10);
        assertThat(count("catalog_level_section")).isEqualTo(18);
    }

    // AC-11: every label is present in FR and AR
    @Test
    void seed_labels_nonBlankInFrAndAr() {
        for (String table : List.of("catalog_cycle", "catalog_level", "catalog_section", "catalog_subject")) {
            assertThat(fixture.owner()
                            .sql("SELECT count(*) FROM " + table
                                    + " WHERE btrim(label_fr) = '' OR btrim(label_ar) = ''")
                            .query(Long.class)
                            .single())
                    .as(table)
                    .isZero();
        }
    }

    // Design 1 / ADR-0014: catalog_cycle.code mirrors platform.Cycle
    @Test
    void seed_cycleCodes_equalPlatformCycle() {
        assertThat(fixture.owner()
                        .sql("SELECT code FROM catalog_cycle ORDER BY sort_order")
                        .query(String.class)
                        .list())
                .containsExactlyElementsOf(
                        Arrays.stream(Cycle.values()).map(Enum::name).toList());
    }

    // AC-11: the endpoint returns cycles -> levels -> sections with FR/AR labels; cacheable per release
    @Test
    void getCatalog_owner_fullTreeWithEtag() {
        MvcTestResult result = new ApiCalls(mvc, fixture).get(CATALOG, OWNER_A, ORG_A);

        assertThat(result).hasStatusOk();
        assertThat(result.getResponse().getHeader(HttpHeaders.ETAG)).isEqualTo("\"3\"");
        assertThat(result.getResponse().getHeader(HttpHeaders.CACHE_CONTROL))
                .contains("private")
                .contains("max-age=3600");
        JsonNode body = Json.body(result);
        assertThat(body.get("catalogVersion").asInt()).isEqualTo(3);
        assertThat(body.get("cycles")).hasSize(4);
        JsonNode secondary = body.get("cycles").get(3);
        assertThat(secondary.get("code").asString()).isEqualTo("SECONDARY");
        assertThat(secondary.get("labelAr").asString()).isEqualTo("المرحلة الثانوية");
        JsonNode fourth = secondary.get("levels").get(3);
        assertThat(fourth.get("code").asString()).isEqualTo("SECONDARY_4");
        assertThat(fourth.get("sectionMode").asString()).isEqualTo("REQUIRED");
        assertThat(fourth.get("sections")).hasSize(7);
        assertThat(fourth.get("sections").get(1).get("shortCode").asString()).isEqualTo("M");
        assertThat(body.get("cycles").get(1).get("levels").get(0).get("sections"))
                .isEmpty();
    }

    // F-101 AC-3a / AC-3b: published calendar of the year, terms inside it and not overlapping
    @Test
    void getCatalog_schoolYears_2026() {
        JsonNode years = Json.body(new ApiCalls(mvc, fixture).get(CATALOG, OWNER_A, ORG_A))
                .get("schoolYears");

        assertThat(years).hasSize(1);
        JsonNode year = years.get(0);
        assertThat(year.get("label").asString()).isEqualTo("2026-2027");
        assertThat(year.get("startDate").asString()).isEqualTo("2026-09-15");
        assertThat(year.get("endDate").asString()).isEqualTo("2027-06-30");
        assertThat(year.get("terms"))
                .extracting(term -> term.get("ordinal").asInt() + " "
                        + term.get("startDate").asString() + " "
                        + term.get("endDate").asString())
                .containsExactly("1 2026-09-15 2026-12-13", "2 2026-12-28 2027-03-14", "3 2027-03-29 2027-06-30");
    }

    // every published calendar would be accepted as an academic year (AC-4)
    @Test
    void seed_schoolYears_validAcademicYears() {
        assertThat(fixture.owner()
                        .sql(
                                "SELECT count(*) FROM catalog_school_year y WHERE (SELECT count(*) FROM catalog_school_term t"
                                        + " WHERE t.school_year_label = y.label AND t.start_date >= y.start_date"
                                        + " AND t.end_date <= y.end_date) <> 3"
                                        + " OR EXISTS (SELECT 1 FROM catalog_school_term a JOIN catalog_school_term b"
                                        + " ON b.school_year_label = a.school_year_label AND b.ordinal = a.ordinal + 1"
                                        + " WHERE a.school_year_label = y.label AND b.start_date <= a.end_date)")
                        .query(Long.class)
                        .single())
                .isZero();
    }

    // AC-11: If-None-Match with the current release -> 304
    @Test
    void getCatalog_currentEtag_notModified() {
        MvcTestResult result = mvc.get()
                .uri(CATALOG)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_B, ORG_B))
                .header(HttpHeaders.IF_NONE_MATCH, "\"3\"")
                .exchange();

        assertThat(result).hasStatus(HttpStatus.NOT_MODIFIED);
    }

    // AC-10 roles: DIRECTOR allowed, TEACHER refused
    @Test
    void getCatalog_roles_directorOkTeacherForbidden() {
        fixture.withEstablishments();
        ApiCalls api = new ApiCalls(mvc, fixture);

        assertThat(api.get(CATALOG, DIRECTOR_A1, ORG_A)).hasStatusOk();
        assertProblem(api.get(CATALOG, TEACHER_A, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
    }

    // F-201: every level except preschool has its usual subjects, one list per section
    @Test
    void seed_usualSubjects_everyLevelAndSection() {
        assertThat(count("catalog_subject")).isEqualTo(27);
        assertThat(count("catalog_level_subject")).isEqualTo(324);
        assertThat(fixture.owner().sql("""
                        SELECT l.code || coalesce(' ' || s.code, '')
                          FROM catalog_level l
                          LEFT JOIN catalog_level_section ls ON ls.level_id = l.id
                          LEFT JOIN catalog_section s ON s.id = ls.section_id
                         WHERE NOT EXISTS (SELECT 1 FROM catalog_level_subject u
                                            WHERE u.level_id = l.id AND u.section_id IS NOT DISTINCT FROM s.id)
                         ORDER BY l.sort_order""").query(String.class).list())
                .containsExactly("PRESCHOOL_PS", "PRESCHOOL_MS", "PRESCHOOL_GS");
    }

    // F-201 AC-9: coefficients only where two sources agree, with the totals written in the spec
    @Test
    void seed_usualCoefficients_onlyForCheckedLevels() {
        assertThat(fixture.owner().sql("""
                        SELECT l.code || coalesce(' ' || s.code, '') || ' ' || trim_scale(sum(u.coefficient))
                          FROM catalog_level_subject u
                          JOIN catalog_level l ON l.id = u.level_id
                          LEFT JOIN catalog_section s ON s.id = u.section_id
                         GROUP BY l.code, l.sort_order, s.code
                        HAVING count(u.coefficient) > 0
                         ORDER BY l.sort_order, s.code""").query(String.class).list())
                .containsExactly(
                        "PREPARATORY_7 24.5",
                        "PREPARATORY_8 24.5",
                        "PREPARATORY_9 24.5",
                        "SECONDARY_1 22.5",
                        "SECONDARY_2 SCIENCES 24.5",
                        "SECONDARY_4 ECONOMICS_MANAGEMENT 19.5",
                        "SECONDARY_4 MATHEMATICS 15");
        // a level is checked as a whole
        assertThat(fixture.owner().sql("""
                        SELECT count(*) FROM (SELECT 1 FROM catalog_level_subject GROUP BY level_id, section_id
                        HAVING count(coefficient) NOT IN (0, count(*))) AS mixed""").query(Long.class).single()).isZero();
    }

    private long count(String table) {
        return fixture.owner()
                .sql("SELECT count(*) FROM " + table)
                .query(Long.class)
                .single();
    }
}
