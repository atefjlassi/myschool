package com.myschool.student.internal.web;

import static com.myschool.testsupport.StudentCalls.FAMILIES;
import static com.myschool.testsupport.StudentCalls.LOOKUPS;
import static com.myschool.testsupport.StudentCalls.STUDENTS;
import static com.myschool.testsupport.StudentCalls.guardianInput;
import static com.myschool.testsupport.StudentCalls.guardians;
import static com.myschool.testsupport.StudentCalls.id;
import static com.myschool.testsupport.StudentCalls.registration;
import static com.myschool.testsupport.StudentCalls.student;
import static com.myschool.testsupport.StudentCalls.studentInput;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/**
 * F-102 AC-34: the log output of the F-102 operations (successes, validation errors, conflicts, duplicates,
 * scope refusals, lookups, searches, the rate limit) contains no name (FR/AR), phone, email, birth date,
 * matricule, notes, address or search term.
 */
@TenantIsolationTest
@RequiredArgsConstructor
@ExtendWith(OutputCaptureExtension.class)
class StudentLogNoPiiIT {

    static final List<String> PERSONAL_DATA = List.of(
            "Zarrouk",
            "Mehdiya",
            "زروق",
            "مهدية",
            "29555123",
            "29555124",
            "mehdi@example.test",
            "2015-07-21",
            "ZK-555",
            "Allergique",
            "Avenue Bourguiba",
            "zarro");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
    }

    @Test
    void f102Operations_logNoPersonalData(CapturedOutput output) {
        Map<String, Object> studentBody =
                studentInput("Zarrouk", "Mehdiya", "زروق", "مهدية", "2015-07-21", ESTABLISHMENT_A1);
        studentBody.put("matricule", "ZK-555");
        studentBody.put("notes", "Allergique");
        Map<String, Object> guardian = guardianInput("Zarrouk", "Mehdi", "+216 29 555 123", true);
        guardian.put("email", "mehdi@example.test");
        Map<String, Object> body = new LinkedHashMap<>(registration(List.of(guardian), studentBody));
        body.put("addressText", "Avenue Bourguiba");

        JsonNode created = calls.registered(body, OWNER_A, ORG_A);
        UUID studentId = id(created, "studentId");
        UUID familyId = id(created, "familyId");
        // conflicts, duplicates, validation, scope, lookups, searches
        calls.register(body, OWNER_A, ORG_A);
        studentBody.remove("matricule");
        calls.register(registration("+216 29 555 124", studentBody), OWNER_A, ORG_A);
        calls.register(
                registration(
                        "29555124",
                        studentInput("زروق", "Mehdiya", "Zarrouk", "مهدية", "2099-01-01", ESTABLISHMENT_A2)),
                SECRETARY_A1,
                ORG_A);
        calls.api()
                .post(
                        guardians(familyId),
                        Map.of(
                                "lastNameFr",
                                "Zarrouk",
                                "firstNameFr",
                                "Mehdiya",
                                "relationship",
                                "OTHER",
                                "phone",
                                "29555123"),
                        OWNER_A,
                        ORG_A);
        calls.api().patch(student(studentId), Map.of("version", 99, "lastNameFr", "Zarrouk"), OWNER_A, ORG_A);
        calls.api().get(student(studentId), OWNER_A, ORG_A);
        calls.api().get(STUDENTS + "?q=" + URLEncoder.encode("zarro", StandardCharsets.UTF_8), OWNER_A, ORG_A);
        calls.api().get(STUDENTS + "?q=29555123", OWNER_A, ORG_A);
        calls.api().get(FAMILIES + "?q=zarro", OWNER_A, ORG_A);
        for (int i = 0; i < 62; i++) {
            calls.api().post(LOOKUPS, Map.of("phone", "29 555 123"), SECRETARY_A1, ORG_A);
        }
        calls.api().post(LOOKUPS, Map.of("phone", "Zarrouk"), OWNER_A, ORG_A);

        String logs = output.getAll();
        for (String value : PERSONAL_DATA) {
            assertThat(logs).as("logs must not contain personal data").doesNotContain(value);
        }
    }
}
