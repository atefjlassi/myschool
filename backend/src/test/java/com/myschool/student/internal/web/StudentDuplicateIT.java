package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StudentCalls.registration;
import static com.myschool.testsupport.StudentCalls.studentInput;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.student.PersonNames;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-102 AC-10, design 4.3: duplicate rule (name keys + birth date), projection, confirmation. */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentDuplicateIT {

    private static final LocalDate BIRTH = LocalDate.of(2016, 3, 14);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private StudentTestData data;
    private UUID existingE1;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        data = new StudentTestData(fixture);
        UUID family = data.family(ORG_A);
        existingE1 = data.student(
                ORG_A,
                family,
                ESTABLISHMENT_A1,
                "00001",
                "ACTIVE",
                new PersonNames("Ben Salah", "Yassine", "بن صالح", "ياسين"),
                BIRTH);
    }

    private MvcTestResult register(String lastFr, String firstFr, String lastAr, String firstAr, LocalDate birth) {
        Map<String, Object> student = studentInput(
                lastFr, firstFr, lastAr, firstAr, birth == null ? null : birth.toString(), ESTABLISHMENT_A1);
        return calls.register(registration(StudentTestData.nextPhone(), student), SECRETARY_A1, ORG_A);
    }

    // FR key match (case, accents, spaces and hyphens ignored) -> 409 with the in-scope match
    @Test
    void register_frenchKeyMatch_409WithDuplicates() {
        MvcTestResult result = register("BENSALAH", "Yassiné", null, null, BIRTH);

        assertProblem(result, HttpStatus.CONFLICT, "student.possibleDuplicate");
        JsonNode duplicates = Json.body(result).get("duplicates");
        assertThat(duplicates).hasSize(1);
        assertThat(duplicates.get(0).get("inScope").asBoolean()).isTrue();
        assertThat(duplicates.get(0).get("id").asString()).isEqualTo(existingE1.toString());
        assertThat(duplicates.get(0).get("matricule").asString()).isEqualTo("00001");
        assertThat(duplicates.get(0).get("birthDate").asString()).isEqualTo("2016-03-14");
    }

    // AR key match with hamza/ta marbuta variants and a hyphen
    @Test
    void register_arabicKeyMatch_hamzaVariants_409() {
        UUID family = data.family(ORG_A);
        data.student(
                ORG_A,
                family,
                ESTABLISHMENT_A1,
                "00002",
                "ACTIVE",
                new PersonNames(null, null, "أسامة", "إيمان"),
                BIRTH);

        MvcTestResult result = register(null, null, "اسامه", "ايمان", BIRTH);

        assertProblem(result, HttpStatus.CONFLICT, "student.possibleDuplicate");
    }

    // a different birth date, or no birth date -> no duplicate
    @Test
    void register_otherOrNoBirthDate_created() {
        assertThat(register("Ben Salah", "Yassine", null, null, BIRTH.plusDays(1)))
                .hasStatus(HttpStatus.CREATED);
        assertThat(register("Ben Salah", "Yassine", null, null, null)).hasStatus(HttpStatus.CREATED);
    }

    // design Q5: an out-of-scope match is names + establishment only
    @Test
    void register_outOfScopeMatch_projected() {
        UUID family = data.family(ORG_A);
        data.student(
                ORG_A,
                family,
                ESTABLISHMENT_A2,
                "00003",
                "ARCHIVED",
                new PersonNames("Trabelsi", "Rania", null, null),
                BIRTH);

        MvcTestResult result = register("Trabelsi", "Rania", null, null, BIRTH);

        JsonNode duplicate = Json.body(result).get("duplicates").get(0);
        assertThat(duplicate.get("inScope").asBoolean()).isFalse();
        assertThat(duplicate.get("id").isNull()).isTrue();
        assertThat(duplicate.get("matricule").isNull()).isTrue();
        assertThat(duplicate.get("birthDate").isNull()).isTrue();
        assertThat(duplicate.get("lastNameFr").asString()).isEqualTo("Trabelsi");
        assertThat(duplicate.get("establishment").get("id").asString()).isEqualTo(ESTABLISHMENT_A2.toString());
    }

    // confirmDuplicate=true creates the student; another tenant's student is never a duplicate (AC-29)
    @Test
    void register_confirmed_created_andOtherTenantIgnored() {
        Map<String, Object> body = new LinkedHashMap<>(registration(
                StudentTestData.nextPhone(),
                studentInput("Ben Salah", "Yassine", null, null, BIRTH.toString(), ESTABLISHMENT_A1)));
        body.put("confirmDuplicate", true);
        assertThat(calls.register(body, OWNER_A, ORG_A)).hasStatus(HttpStatus.CREATED);

        MvcTestResult inB = calls.register(
                registration(
                        StudentTestData.nextPhone(),
                        studentInput(
                                "Ben Salah", "Yassine", null, null, BIRTH.toString(), TenantFixture.ESTABLISHMENT_B1)),
                OWNER_B,
                ORG_B);
        assertThat(inB).hasStatus(HttpStatus.CREATED);
    }
}
