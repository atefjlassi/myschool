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
        assertThat(count("catalog_release")).isEqualTo(1);
        assertThat(count("catalog_cycle")).isEqualTo(4);
        assertThat(count("catalog_level")).isEqualTo(16);
        assertThat(count("catalog_section")).isEqualTo(10);
        assertThat(count("catalog_level_section")).isEqualTo(18);
    }

    // AC-11: every label is present in FR and AR
    @Test
    void seed_labels_nonBlankInFrAndAr() {
        for (String table : List.of("catalog_cycle", "catalog_level", "catalog_section")) {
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
        assertThat(result.getResponse().getHeader(HttpHeaders.ETAG)).isEqualTo("\"1\"");
        assertThat(result.getResponse().getHeader(HttpHeaders.CACHE_CONTROL))
                .contains("private")
                .contains("max-age=3600");
        JsonNode body = Json.body(result);
        assertThat(body.get("catalogVersion").asInt()).isEqualTo(1);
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

    // AC-11: If-None-Match with the current release -> 304
    @Test
    void getCatalog_currentEtag_notModified() {
        MvcTestResult result = mvc.get()
                .uri(CATALOG)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_B, ORG_B))
                .header(HttpHeaders.IF_NONE_MATCH, "\"1\"")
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

    private long count(String table) {
        return fixture.owner()
                .sql("SELECT count(*) FROM " + table)
                .query(Long.class)
                .single();
    }
}
