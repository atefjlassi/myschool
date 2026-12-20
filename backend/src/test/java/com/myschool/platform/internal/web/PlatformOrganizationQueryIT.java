package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.platform.ActiveStudentCounts;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-004 AC-10: organization list (status filter, FR/AR/slug search with escaping, paging, sort
 * whitelist, active student counts from the {@link ActiveStudentCounts} SPI across tenants, implemented by
 * the student module since F-102).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class PlatformOrganizationQueryIT {

    private static final String BASE = "/api/v1/platform/organizations";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-10 + F-102 AC-36: columns of the list and real active counts (archived excluded; 0 when none)
    @Test
    void list_default_returnsColumnsAndActiveStudentCounts() {
        fixture.withEstablishments();
        StudentTestData data = new StudentTestData(fixture);
        UUID familyA = data.family(ORG_A);
        data.student(ORG_A, familyA, ESTABLISHMENT_A1, "A1");
        data.student(ORG_A, familyA, ESTABLISHMENT_A2, "A2");
        data.student(ORG_A, familyA, ESTABLISHMENT_A1, "A3", "ARCHIVED");
        UUID familyB = data.family(ORG_B);
        data.student(ORG_B, familyB, ESTABLISHMENT_B1, "B1");

        JsonNode body = Json.body(list(""));

        assertThat(body.get("page").get("totalElements").asLong()).isEqualTo(3);
        JsonNode alpha = item(body, ORG_A);
        assertThat(alpha.get("legalNameFr").asString()).isEqualTo(TenantFixture.ORG_A_NAME_FR);
        assertThat(alpha.get("status").asString()).isEqualTo("ACTIVE");
        assertThat(alpha.get("planMaxStudents").asInt()).isEqualTo(300);
        assertThat(alpha.get("planExpiresOn").asString()).isEqualTo("2027-09-30");
        assertThat(alpha.get("createdAt").asString()).isNotBlank();
        assertThat(alpha.get("activeStudents").asInt()).isEqualTo(2);
        assertThat(item(body, ORG_B).get("activeStudents").asInt()).isEqualTo(1);
        assertThat(item(body, ORG_WITHOUT_MEMBERS).get("activeStudents").asInt())
                .isZero();
    }

    // AC-10: filter by status (repeatable)
    @Test
    void list_statusFilter_onlyMatching() {
        fixture.setOrganizationStatus(ORG_B, "SUSPENDED");

        assertThat(ids(list("?status=SUSPENDED"))).containsExactly(ORG_B.toString());
        assertThat(ids(list("?status=SUSPENDED&status=ACTIVE"))).hasSize(3);
        assertThat(ids(list("?status=ARCHIVED"))).isEmpty();
    }

    // AC-10: search by FR name, AR name and slug, case-insensitive
    @Test
    void list_search_matchesFrenchArabicAndSlug() {
        assertThat(ids(list("?q=ALPHA"))).containsExactly(ORG_A.toString());
        assertThat(ids(list("?q=ألفا"))).containsExactly(ORG_A.toString());
        assertThat(ids(list("?q=org-0b"))).containsExactly(ORG_B.toString());
    }

    // AC-10: % and _ are literal characters, not wildcards
    @Test
    void list_searchWithWildcards_escaped() {
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO organization (id, slug, legal_name_fr, phone, plan_max_students, plan_expires_on)"
                        + " VALUES (?, 'cent-pour-cent', '100% Réussite', '+21671000009', 10, DATE '2027-01-01')")
                .param(UUID.randomUUID())
                .update());

        assertThat(Json.body(search("%")).get("content").findValuesAsString("legalNameFr"))
                .containsExactly("100% Réussite");
        assertThat(ids(search("_"))).isEmpty();
    }

    // AC-10: paging metadata
    @Test
    void list_paging_sizeAndPages() {
        JsonNode first = Json.body(list("?size=2&page=0&sort=legalNameFr,asc"));
        JsonNode second = Json.body(list("?size=2&page=1&sort=legalNameFr,asc"));

        assertThat(first.get("content").size()).isEqualTo(2);
        assertThat(first.get("page").get("totalPages").asInt()).isEqualTo(2);
        assertThat(first.get("page").get("number").asInt()).isZero();
        assertThat(second.get("content").size()).isEqualTo(1);
    }

    // AC-10: sort whitelist
    @Test
    void list_sortByName_ascAndDesc() {
        assertThat(Json.body(list("?sort=legalNameFr,asc")).get("content").findValuesAsString("legalNameFr"))
                .containsExactly("École Alpha", "École Beta", "École Gamma");
        assertThat(Json.body(list("?sort=legalNameFr,desc")).get("content").findValuesAsString("legalNameFr"))
                .containsExactly("École Gamma", "École Beta", "École Alpha");
    }

    // AC-10: anything outside the whitelist is a 400
    @Test
    void list_sortNotWhitelisted_400() {
        assertProblem(list("?sort=phone,asc"), HttpStatus.BAD_REQUEST, "request.invalid");
        assertProblem(list("?size=101"), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    private MvcTestResult list(String query) {
        return mvc.get()
                .uri(BASE + query)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(PLATFORM_ADMIN, null))
                .exchange();
    }

    /** {@code q} as a URI variable: MockMvc encodes it (a literal {@code %} stays a {@code %}). */
    private MvcTestResult search(String q) {
        return mvc.get()
                .uri(BASE + "?q={q}", q)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(PLATFORM_ADMIN, null))
                .exchange();
    }

    private static List<String> ids(MvcTestResult result) {
        assertThat(result).hasStatus(HttpStatus.OK);
        List<String> ids = new ArrayList<>();
        Json.body(result).get("content").forEach(item -> ids.add(item.get("id").asString()));
        return ids;
    }

    private static JsonNode item(JsonNode body, UUID id) {
        for (JsonNode item : body.get("content")) {
            if (item.get("id").asString().equals(id.toString())) {
                return item;
            }
        }
        throw new AssertionError("organization not listed: " + id);
    }
}
