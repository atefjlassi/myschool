package com.myschool.academic.internal.web;

import static com.myschool.testsupport.ApiCalls.classes;
import static com.myschool.testsupport.ApiCalls.level;
import static com.myschool.testsupport.ApiCalls.newClass;
import static com.myschool.testsupport.ApiCalls.offeredLevels;
import static com.myschool.testsupport.ApiCalls.selection;
import static com.myschool.testsupport.ApiCalls.yearBody;
import static com.myschool.testsupport.ApiCalls.years;
import static com.myschool.testsupport.CatalogIds.LETTERS;
import static com.myschool.testsupport.CatalogIds.MATHEMATICS;
import static com.myschool.testsupport.CatalogIds.PRIMARY_1;
import static com.myschool.testsupport.CatalogIds.SECONDARY_4;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-102 AC-37: school year and number of classes of the home page, in the caller's scope. */
@TenantIsolationTest
@RequiredArgsConstructor
class AcademicOverviewIT {

    private static final String URI = "/api/v1/academic-overview";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;

    /** First calendar year of today's school year, or of the next one during the summer break. */
    private int startYear;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
        LocalDate today = LocalDate.now(ZoneId.of("Africa/Tunis"));
        startYear = today.getMonthValue() <= 6 ? today.getYear() - 1 : today.getYear();
    }

    @Test
    void overview_noYear_nullLabelAndZero() {
        assertOverview(OWNER_A, ORG_A, null, 0);
    }

    // active classes only, summed over the caller's establishments; other tenants see nothing
    @Test
    void overview_countsActiveClassesInScope() {
        String uri = createYear(ESTABLISHMENT_A1, label(0), "1A", "1B", "1C");
        JsonNode first = Json.body(api.get(uri, OWNER_A, ORG_A)).get("content").get(0);
        api.patch(
                uri + "/" + first.get("id").asString(),
                Map.of("version", first.get("version").asLong(), "active", false),
                OWNER_A,
                ORG_A);
        createYear(ESTABLISHMENT_A2, label(0), "2A");

        assertOverview(OWNER_A, ORG_A, label(0), 3);
        for (TestUser user : List.of(DIRECTOR_A1, SECRETARY_A1, ACCOUNTANT_A1)) {
            assertOverview(user, ORG_A, label(0), 2);
        }
        assertOverview(OWNER_B, ORG_B, null, 0);

        // per establishment, in the caller's scope only
        JsonNode owner = Json.body(api.get(URI, OWNER_A, ORG_A)).get("establishments");
        assertThat(owner)
                .extracting(AcademicOverviewIT::describe)
                .containsExactly(
                        ESTABLISHMENT_A1 + " " + label(0) + " 1 2", ESTABLISHMENT_A2 + " " + label(0) + " 1 1");
        JsonNode director = Json.body(api.get(URI, DIRECTOR_A1, ORG_A)).get("establishments");
        assertThat(director)
                .extracting(AcademicOverviewIT::describe)
                .containsExactly(ESTABLISHMENT_A1 + " " + label(0) + " 1 2");
        assertThat(Json.body(api.get(URI, OWNER_B, ORG_B)).get("establishments").toString())
                .doesNotContain(ESTABLISHMENT_A1.toString())
                .doesNotContain(ESTABLISHMENT_A2.toString());
    }

    // a level offered in two sections is one level; an establishment without a year has zeros
    @Test
    void overview_levelsCountedOnce_noYearZero() {
        UUID yearId = UUID.fromString(api.postJson(years(ESTABLISHMENT_A1), yearBody(label(0)), OWNER_A, ORG_A)
                .get("id")
                .asString());
        api.put(
                offeredLevels(ESTABLISHMENT_A1, yearId),
                selection(level(PRIMARY_1), level(SECONDARY_4, LETTERS, MATHEMATICS)),
                OWNER_A,
                ORG_A);

        assertThat(Json.body(api.get(URI, OWNER_A, ORG_A)).get("establishments"))
                .extracting(AcademicOverviewIT::describe)
                .containsExactly(ESTABLISHMENT_A1 + " " + label(0) + " 2 0", ESTABLISHMENT_A2 + " null 0 0");
    }

    // a past year is not counted; different labels give no common label
    @Test
    void overview_pastYearIgnored_differentLabelsNull() {
        createYear(ESTABLISHMENT_A1, label(-1), "1A", "1B");
        createYear(ESTABLISHMENT_A1, label(0), "1A");
        assertOverview(OWNER_A, ORG_A, label(0), 1);

        createYear(ESTABLISHMENT_A2, label(-1), "2A");
        assertOverview(OWNER_A, ORG_A, null, 2);
        assertOverview(DIRECTOR_A1, ORG_A, label(0), 1);
    }

    @Test
    void overview_teacherOrParent_403() {
        for (TestUser user : List.of(TEACHER_A, PARENT_AB)) {
            assertProblem(api.get(URI, user, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        }
    }

    /** id, year label, levels, classes. */
    private static String describe(JsonNode establishment) {
        JsonNode label = establishment.get("academicYearLabel");
        return establishment.get("establishmentId").asString() + " "
                + (label == null || label.isNull() ? "null" : label.asString()) + " "
                + establishment.get("offeredLevelCount").asLong() + " "
                + establishment.get("activeClassCount").asLong();
    }

    private String label(int offset) {
        return (startYear + offset) + "-" + (startYear + offset + 1);
    }

    /** A year with one level and the named classes; returns the classes URI. */
    private String createYear(UUID establishmentId, String label, String... names) {
        UUID yearId = UUID.fromString(api.postJson(years(establishmentId), yearBody(label), OWNER_A, ORG_A)
                .get("id")
                .asString());
        String level = Json.body(
                        api.put(offeredLevels(establishmentId, yearId), selection(level(PRIMARY_1)), OWNER_A, ORG_A))
                .get("content")
                .get(0)
                .get("id")
                .asString();
        String uri = classes(establishmentId, yearId);
        List<Map<String, Object>> batch =
                Arrays.stream(names).map(name -> newClass(level, name)).toList();
        assertThat(api.post(uri, Map.of("classes", batch), OWNER_A, ORG_A)).hasStatus(HttpStatus.CREATED);
        return uri;
    }

    private void assertOverview(TestUser user, UUID tenant, String label, long classCount) {
        JsonNode body = Json.body(api.get(URI, user, tenant));
        JsonNode actual = body.get("academicYearLabel");
        assertThat(actual == null || actual.isNull() ? null : actual.asString()).isEqualTo(label);
        assertThat(body.get("activeClassCount").asLong()).isEqualTo(classCount);
    }
}
