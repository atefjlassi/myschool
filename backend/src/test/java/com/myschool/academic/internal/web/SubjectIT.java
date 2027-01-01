package com.myschool.academic.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TeachingSchool.texts;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-201 AC-5, AC-6, AC-21 to AC-24: the subjects of a school. */
@TenantIsolationTest
@RequiredArgsConstructor
class SubjectIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private ApiCalls api;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        api = new ApiCalls(mvc, fixture);
    }

    static String subjects(UUID establishmentId) {
        return ApiCalls.establishment(establishmentId) + "/subjects";
    }

    static Map<String, Object> names(String nameFr, String nameAr) {
        Map<String, Object> body = new HashMap<>();
        body.put("nameFr", nameFr);
        body.put("nameAr", nameAr);
        return body;
    }

    // AC-5, AC-22: both names, cleaned; audited with ids only
    @Test
    void create_bothNames_savedAndAudited() {
        MvcTestResult result =
                api.post(subjects(ESTABLISHMENT_A1), names("  Robotique ", " الروبوتيك "), DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode body = Json.body(result);
        assertThat(body.get("nameFr").asString()).isEqualTo("Robotique");
        assertThat(body.get("nameAr").asString()).isEqualTo("الروبوتيك");
        assertThat(fixture.auditRows("subject.created")).singleElement().satisfies(row -> {
            assertThat(row).containsEntry("target_type", "SUBJECT").containsEntry("outcome", "ok");
            assertThat(row.get("target_id")).hasToString(body.get("id").asString());
            assertThat(row.toString()).doesNotContain("Robotique");
        });
    }

    // AC-5: both names are required, each in its script
    @Test
    void create_missingOrWrongScript_400OnTheField() {
        assertFieldError(names("Robotique", "  "), "nameAr", "validation.required");
        assertFieldError(names("الروبوتيك", "الروبوتيك"), "nameFr", "person.latinOnly");
        assertFieldError(names("Robotique", "Robotique"), "nameAr", "person.arabicOnly");
        assertFieldError(names("R".repeat(81), "الروبوتيك"), "nameFr", "validation.tooLong");
        assertThat(texts(list(ESTABLISHMENT_A1), "nameFr")).isEmpty();
    }

    // AC-5: same name in either language, ignoring capitals, accents and Arabic letter variants
    @Test
    void create_sameNameInOneLanguage_409OnTheField() {
        create(ESTABLISHMENT_A1, "Théâtre", "الإعلامية");

        MvcTestResult french = api.post(subjects(ESTABLISHMENT_A1), names("THEATRE", "المسرح"), OWNER_A, ORG_A);
        assertProblem(french, HttpStatus.CONFLICT, "subject.duplicateName");
        assertThat(texts(Json.body(french).get("errors"), "field")).containsExactly("nameFr");

        MvcTestResult arabic = api.post(subjects(ESTABLISHMENT_A1), names("Autre", "الاعلامية"), OWNER_A, ORG_A);
        assertProblem(arabic, HttpStatus.CONFLICT, "subject.duplicateName");
        assertThat(texts(Json.body(arabic).get("errors"), "field")).containsExactly("nameAr");

        // another school of the organization has its own subjects
        assertThat(api.post(subjects(ESTABLISHMENT_A2), names("Théâtre", "الإعلامية"), OWNER_A, ORG_A))
                .hasStatus(HttpStatus.CREATED);
    }

    // AC-6: rename, with the version; its own name is not a duplicate
    @Test
    void rename_newNames_savedForAllLevels() {
        JsonNode subject = create(ESTABLISHMENT_A1, "Robotique", "الروبوتيك");
        String uri = subjects(ESTABLISHMENT_A1) + "/" + subject.get("id").asString();
        Map<String, Object> body = names("ROBOTIQUE", "الروبوتيك");
        body.put("version", subject.get("version").asLong());

        MvcTestResult result = api.patch(uri, body, DIRECTOR_A1, ORG_A);

        assertThat(result).hasStatusOk();
        assertThat(texts(list(ESTABLISHMENT_A1), "nameFr")).containsExactly("ROBOTIQUE");
        assertThat(fixture.auditRows("subject.renamed")).hasSize(1);
        assertProblem(api.patch(uri, body, DIRECTOR_A1, ORG_A), HttpStatus.CONFLICT, "resource.conflict");
    }

    // AC-21, AC-23: another school for a director; another school or organization in the path
    @Test
    void subject_outOfScope_notReachable() {
        JsonNode subject = create(ESTABLISHMENT_A1, "Robotique", "الروبوتيك");
        String id = subject.get("id").asString();
        Map<String, Object> body = names("Échecs", "الشطرنج");
        body.put("version", 0);

        assertProblem(api.get(subjects(ESTABLISHMENT_A2), DIRECTOR_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                api.patch(subjects(ESTABLISHMENT_A2) + "/" + id, body, OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "subject.notFound");
        assertProblem(
                api.patch(subjects(ESTABLISHMENT_B1) + "/" + id, body, OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "subject.notFound");
        assertProblem(
                api.get(subjects(ESTABLISHMENT_A1), OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(
                api.post(subjects(ESTABLISHMENT_A1), names("Échecs", "الشطرنج"), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertThat(texts(list(ESTABLISHMENT_A1), "nameFr")).containsExactly("Robotique");
    }

    // AC-24
    @Test
    void suspendedOrganization_readableNotWritable() {
        create(ESTABLISHMENT_A1, "Robotique", "الروبوتيك");
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertThat(api.get(subjects(ESTABLISHMENT_A1), OWNER_A, ORG_A)).hasStatusOk();
        assertProblem(
                api.post(subjects(ESTABLISHMENT_A1), names("Échecs", "الشطرنج"), OWNER_A, ORG_A),
                HttpStatus.FORBIDDEN,
                "organization.suspended");
    }

    private JsonNode create(UUID establishmentId, String nameFr, String nameAr) {
        return api.postJson(subjects(establishmentId), names(nameFr, nameAr), OWNER_A, ORG_A);
    }

    private JsonNode list(UUID establishmentId) {
        return Json.body(api.get(subjects(establishmentId), OWNER_A, ORG_A)).get("content");
    }

    private void assertFieldError(Map<String, Object> body, String field, String code) {
        MvcTestResult result = api.post(subjects(ESTABLISHMENT_A1), body, OWNER_A, ORG_A);
        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(Json.body(result).get("errors").toString())
                .isEqualTo("[{\"field\":\"" + field + "\",\"code\":\"" + code + "\"}]");
    }
}
