package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StudentCalls.FAMILIES;
import static com.myschool.testsupport.StudentCalls.errors;
import static com.myschool.testsupport.StudentCalls.guardianInput;
import static com.myschool.testsupport.StudentCalls.id;
import static com.myschool.testsupport.StudentCalls.registration;
import static com.myschool.testsupport.StudentCalls.student;
import static com.myschool.testsupport.StudentCalls.studentInput;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-102 AC-1..AC-9, AC-11, design 6.2/6.5: registration and sibling creation. */
@TenantIsolationTest
@RequiredArgsConstructor
class FamilyRegistrationIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private StudentTestData data;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        data = new StudentTestData(fixture);
    }

    // AC-1, AC-25: one guardian + one student, atomically, matricule 00001, primary guardian, establishment E1
    @Test
    void register_secretary_createsFamilyGuardianStudentAtomically() {
        MvcTestResult result = calls.register(
                registration(
                        "98 123 456",
                        studentInput("ben salah", "yassine", "بن صالح", "ياسين", "2016-03-14", ESTABLISHMENT_A1)),
                SECRETARY_A1,
                ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode created = Json.body(result);
        assertThat(created.get("matricule").asString()).isEqualTo("00001");
        assertThat(result.getResponse().getHeader("Location")).isEqualTo(student(id(created, "studentId")));
        JsonNode detail = calls.get(student(id(created, "studentId")), SECRETARY_A1, ORG_A);
        assertThat(detail.get("lastNameFr").asString()).isEqualTo("Ben Salah");
        assertThat(detail.get("firstNameFr").asString()).isEqualTo("Yassine");
        assertThat(detail.get("status").asString()).isEqualTo("ACTIVE");
        assertThat(detail.get("establishment").get("id").asString()).isEqualTo(ESTABLISHMENT_A1.toString());
        assertThat(detail.get("family").get("guardians")).hasSize(1);
        JsonNode guardian = detail.get("family").get("guardians").get(0);
        assertThat(guardian.get("primary").asBoolean()).isTrue();
        // AC-4: stored E.164
        assertThat(guardian.get("phone").asString()).isEqualTo("+21698123456");
        assertThat(detail.get("documentGaps")).isEmpty();
    }

    // AC-2, AC-3: two guardians, exactly one primary; a non-primary guardian may have no phone
    @Test
    void register_twoGuardians_secondWithoutPhone_ok() {
        Map<String, Object> second = guardianInput("Testeur", "Père", null, false);
        JsonNode created = calls.registered(
                registration(
                        List.of(guardianInput("Testeur", "Mère", "0021698000001", true), second),
                        studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);

        JsonNode guardians = calls.get(student(id(created, "studentId")), OWNER_A, ORG_A)
                .get("family")
                .get("guardians");
        assertThat(guardians).hasSize(2);
        assertThat(guardians.get(0).get("primary").asBoolean()).isTrue();
        assertThat(guardians.get(0).get("phone").asString()).isEqualTo("+21698000001");
        assertThat(guardians.get(1).get("primary").asBoolean()).isFalse();
        assertThat(guardians.get(1).get("phone").isNull()).isTrue();
    }

    // AC-3: primary without phone -> field error on that phone; nothing created
    @Test
    void register_primaryWithoutPhone_fieldError() {
        MvcTestResult result = calls.register(
                registration(
                        List.of(guardianInput("Testeur", "Mère", null, true)),
                        studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(errors(result)).containsExactly("guardians[0].phone:guardian.phoneRequiredForPrimary");
        assertThat(count("family")).isZero();
    }

    // AC-2: no primary, two primaries -> family.primaryGuardianRequired
    @Test
    void register_primaryCountNotOne_fieldError() {
        MvcTestResult result = calls.register(
                registration(
                        List.of(
                                guardianInput("Testeur", "Mère", "20000001", true),
                                guardianInput("Testeur", "Père", "20000002", true)),
                        studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);

        assertThat(errors(result)).containsExactly("guardians:family.primaryGuardianRequired");
    }

    // AC-4, AC-5, AC-7: script, pair, phone and birth-date errors with indexed paths
    @Test
    void register_invalidFields_indexedFieldErrors() {
        Map<String, Object> guardian = guardianInput("Testeur", "Mère", "1234567", true);
        Map<String, Object> second = guardianInput("بن صالح", "Père", "20000009", false);
        Map<String, Object> student = studentInput("Testeur", null, "Test", "طفل", "2099-01-01", ESTABLISHMENT_A1);

        MvcTestResult result = calls.register(registration(List.of(guardian, second), student), OWNER_A, ORG_A);

        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(errors(result))
                .containsExactlyInAnyOrder(
                        "guardians[0].phone:phone.invalid",
                        "guardians[1].lastNameFr:person.latinOnly",
                        "student.firstNameFr:person.firstNameMissing",
                        "student.lastNameAr:person.arabicOnly",
                        "student.birthDate:student.birthDateOutOfRange");
    }

    // AC-5: no name at all -> person.nameMissing on lastNameFr
    @Test
    void register_noStudentName_nameMissing() {
        Map<String, Object> student = new LinkedHashMap<>();
        student.put("establishmentId", ESTABLISHMENT_A1.toString());

        MvcTestResult result = calls.register(registration("20000010", student), OWNER_A, ORG_A);

        assertThat(errors(result)).containsExactly("student.lastNameFr:person.nameMissing");
    }

    // AC-6: one script only, no birth date or gender -> accepted with documentGaps
    @Test
    void register_incomplete_acceptedWithDocumentGaps() {
        JsonNode created = calls.registerSimple("Testeur", "Enfant", "20000011", ESTABLISHMENT_A1, OWNER_A, ORG_A);

        JsonNode detail = calls.get(student(id(created, "studentId")), OWNER_A, ORG_A);
        assertThat(detail.get("documentGaps"))
                .extracting(JsonNode::asString)
                .containsExactly("NAME_AR", "BIRTH_DATE", "GENDER");
        assertThat(detail.get("family").get("guardians").get(0).get("documentGaps"))
                .extracting(JsonNode::asString)
                .containsExactly("NAME_AR");
    }

    // AC-7: today and exactly 30 years ago are accepted; tomorrow is refused
    @Test
    void register_birthDateBounds() {
        LocalDate today = LocalDate.now(ZoneId.of("Africa/Tunis"));
        assertThat(calls.register(
                        registration(
                                "20000012", studentInput("Aa", "Bb", "أ", "ب", today.toString(), ESTABLISHMENT_A1)),
                        OWNER_A,
                        ORG_A))
                .hasStatus(HttpStatus.CREATED);
        assertThat(calls.register(
                        registration(
                                "20000013",
                                studentInput(
                                        "Cc",
                                        "Dd",
                                        "ج",
                                        "د",
                                        today.minusYears(30).toString(),
                                        ESTABLISHMENT_A1)),
                        OWNER_A,
                        ORG_A))
                .hasStatus(HttpStatus.CREATED);
        MvcTestResult tomorrow = calls.register(
                registration(
                        "20000014",
                        studentInput("Ee", "Ff", "ه", "و", today.plusDays(1).toString(), ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);
        assertThat(errors(tomorrow)).containsExactly("student.birthDate:student.birthDateOutOfRange");
    }

    // AC-9: a known phone -> 409 guardian.phoneInUse with the index; nothing created, next_number unchanged
    @Test
    void register_knownPhone_409IndexedAndRolledBack() {
        UUID familyId = data.family(ORG_A);
        String known = data.guardianPhone(familyId);
        long familiesBefore = count("family");

        MvcTestResult result = calls.register(
                registration(
                        List.of(
                                guardianInput("Testeur", "Mère", "20000020", true),
                                guardianInput("X", "Y", known, false)),
                        studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);

        assertProblem(result, HttpStatus.CONFLICT, "guardian.phoneInUse");
        assertThat(errors(result)).containsExactly("guardians[1].phone:guardian.phoneInUse");
        assertThat(count("family")).isEqualTo(familiesBefore);
        assertThat(count("student")).isZero();
        assertThat(nextNumber()).isIn(null, 1L);
    }

    // design 6.2: the same phone twice in the request -> 409 on the second index
    @Test
    void register_samePhoneTwice_409OnSecondIndex() {
        MvcTestResult result = calls.register(
                registration(
                        List.of(
                                guardianInput("Testeur", "Mère", "20000021", true),
                                guardianInput("Testeur", "Père", "+216 20 000 021", false)),
                        studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);

        assertProblem(result, HttpStatus.CONFLICT, "guardian.phoneInUse");
        assertThat(errors(result)).containsExactly("guardians[1].phone:guardian.phoneInUse");
    }

    // design 2: establishment outside the write scope -> 403; ACCOUNTANT cannot register (role gate)
    @Test
    void register_establishmentOutOfScope_403() {
        Map<String, Object> body = registration(
                "20000022", studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", ESTABLISHMENT_A2));

        assertProblem(calls.register(body, SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(calls.register(body, ACCOUNTANT_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(count("family")).isZero();
    }

    // design 2: an unknown establishment for an organization-wide caller -> 400 validation.invalid
    @Test
    void register_unknownEstablishment_400() {
        Map<String, Object> body = registration(
                "20000023", studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", UUID.randomUUID()));

        MvcTestResult result = calls.register(body, OWNER_A, ORG_A);

        assertThat(errors(result)).containsExactly("student.establishmentId:validation.invalid");
    }

    // AC-26 / design 6.2 step 3: a matricule from a SECRETARY -> 403; from a DIRECTOR -> kept as typed
    @Test
    void register_manualMatricule_secretary403_directorAccepted() {
        Map<String, Object> student =
                studentInput("Testeur", "Enfant", "المختبر", "طفل", "2015-01-01", ESTABLISHMENT_A1);
        student.put("matricule", "ol-77");

        assertProblem(
                calls.register(registration("20000024", student), SECRETARY_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        JsonNode created = calls.registered(registration("20000025", student), DIRECTOR_A1, ORG_A);
        assertThat(created.get("matricule").asString()).isEqualTo("ol-77");
        // AC-26: the same matricule, other case -> 409 student.matriculeInUse
        Map<String, Object> other = studentInput("Autre", "Enfant", "اخر", "طفل", "2014-01-01", ESTABLISHMENT_A1);
        other.put("matricule", "OL-77");
        MvcTestResult duplicate = calls.register(registration("20000026", other), DIRECTOR_A1, ORG_A);
        assertProblem(duplicate, HttpStatus.CONFLICT, "student.matriculeInUse");
        assertThat(errors(duplicate)).containsExactly("student.matricule:student.matriculeInUse");
    }

    // AC-11 / Gate 2 Q6: a sibling may be added to a family whose children are all elsewhere (in-scope target)
    @Test
    void addSibling_invisibleFamily_inScopeEstablishment_created() {
        UUID familyId = data.family(ORG_A);
        data.student(ORG_A, familyId, ESTABLISHMENT_A2, "E2-001");

        MvcTestResult result = calls.api()
                .post(
                        FAMILIES + "/" + familyId + "/students",
                        Map.of(
                                "student",
                                studentInput("Testeur", "Cadet", "المختبر", "صغير", "2019-05-05", ESTABLISHMENT_A1)),
                        SECRETARY_A1,
                        ORG_A);

        assertThat(result).hasStatus(HttpStatus.CREATED);
        JsonNode created = Json.body(result);
        assertThat(id(created, "familyId")).isEqualTo(familyId);
        JsonNode detail = calls.get(student(id(created, "studentId")), SECRETARY_A1, ORG_A);
        JsonNode sibling = detail.get("family").get("siblings").get(0);
        // AC-28: the E2 sibling is names + establishment only
        assertThat(sibling.get("inScope").asBoolean()).isFalse();
        assertThat(sibling.get("matricule").isNull()).isTrue();
        assertThat(sibling.get("id").isNull()).isTrue();
        assertThat(sibling.get("establishment").get("id").asString()).isEqualTo(ESTABLISHMENT_A2.toString());
    }

    // AC-11: target establishment out of scope -> 403; unknown family -> 404
    @Test
    void addSibling_outOfScopeEstablishment403_unknownFamily404() {
        UUID familyId = data.family(ORG_A);
        data.student(ORG_A, familyId, ESTABLISHMENT_A1, "E1-001");
        Map<String, Object> body =
                Map.of("student", studentInput("Testeur", "Cadet", "المختبر", "صغير", "2019-05-05", ESTABLISHMENT_A2));

        assertProblem(
                calls.api().post(FAMILIES + "/" + familyId + "/students", body, SECRETARY_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        assertProblem(
                calls.api().post(FAMILIES + "/" + UUID.randomUUID() + "/students", body, OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "family.notFound");
    }

    private long count(String table) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT count(*) FROM " + table + " WHERE tenant_id = ?")
                .param(ORG_A)
                .query(Long.class)
                .single());
    }

    private Long nextNumber() {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT next_number FROM student_numbering WHERE tenant_id = ?")
                .param(ORG_A)
                .query(Long.class)
                .optional()
                .orElse(null));
    }
}
