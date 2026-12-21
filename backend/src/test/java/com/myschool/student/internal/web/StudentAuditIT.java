package com.myschool.student.internal.web;

import static com.myschool.testsupport.StudentCalls.NUMBERING;
import static com.myschool.testsupport.StudentCalls.family;
import static com.myschool.testsupport.StudentCalls.guardian;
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

import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/**
 * F-102 AC-31, design 7.1: each write's audit row (action, target, context, outcome); failures {@code
 * denied}/{@code error} survive the rollback; no personal data in any audit row.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentAuditIT {

    static final String PHONE = "+21629777001";
    static final String PHONE_2 = "+21629777002";
    private static final UUID SECRETARY_A1_ID = TenantFixture.SECRETARY_A1.id();

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
    }

    private List<Map<String, Object>> rows(String action) {
        return fixture.auditRows(action);
    }

    // AC-31: the full lifecycle writes one ok row per action, with ids and the FAMILY context
    @Test
    void lifecycle_rowsPerAction_andNoPersonalData() {
        JsonNode created = calls.registered(
                registration(
                        PHONE,
                        studentInput("Ben Salah", "Yassine", "بن صالح", "ياسين", "2016-03-14", ESTABLISHMENT_A1)),
                SECRETARY_A1,
                ORG_A);
        UUID studentId = id(created, "studentId");
        UUID familyId = id(created, "familyId");
        assertThat(rows("family.created")).singleElement().satisfies(row -> {
            assertThat(row.get("target_id")).isEqualTo(familyId);
            assertThat(row.get("context_type")).isEqualTo("FAMILY");
            assertThat(row.get("outcome")).isEqualTo("ok");
        });
        assertThat(rows("guardian.created")).singleElement().satisfies(row -> {
            assertThat(row.get("target_type")).isEqualTo("GUARDIAN");
            assertThat(row.get("context_id")).isEqualTo(familyId);
        });
        assertThat(rows("student.created")).singleElement().satisfies(row -> {
            assertThat(row.get("target_id")).isEqualTo(studentId);
            assertThat(row.get("actor_user_id")).isEqualTo(SECRETARY_A1_ID);
        });

        long version =
                calls.get(student(studentId), OWNER_A, ORG_A).get("version").asLong();
        calls.api().patch(student(studentId), Map.of("version", version, "notes", "Notes privées"), OWNER_A, ORG_A);
        version++;
        String today = LocalDate.now(ZoneId.of("Africa/Tunis")).toString();
        calls.api()
                .post(
                        student(studentId) + "/archive",
                        Map.of("version", version, "archivedOn", today, "reason", "LEFT"),
                        OWNER_A,
                        ORG_A);
        version++;
        calls.api().post(student(studentId) + "/restore", Map.of("version", version), OWNER_A, ORG_A);
        version++;
        calls.api()
                .post(
                        student(studentId) + "/change-establishment",
                        Map.of("version", version, "establishmentId", ESTABLISHMENT_A2),
                        OWNER_A,
                        ORG_A);
        JsonNode guardian = Json.body(calls.api()
                .post(
                        guardians(familyId),
                        Map.of(
                                "lastNameFr",
                                "Testeur",
                                "firstNameFr",
                                "Oncle",
                                "relationship",
                                "OTHER",
                                "phone",
                                PHONE_2,
                                "email",
                                "oncle@example.test"),
                        OWNER_A,
                        ORG_A));
        UUID guardianId = id(guardian, "id");
        calls.api()
                .patch(
                        guardian(familyId, guardianId),
                        Map.of("version", guardian.get("version").asLong(), "firstNameFr", "Tonton"),
                        OWNER_A,
                        ORG_A);
        long familyVersion =
                calls.get(family(familyId), OWNER_A, ORG_A).get("version").asLong();
        calls.api()
                .patch(
                        family(familyId),
                        Map.of("version", familyVersion, "addressText", "12 rue des Oliviers"),
                        OWNER_A,
                        ORG_A);
        calls.api().delete(guardian(familyId, guardianId) + "?version=1", OWNER_A, ORG_A);
        calls.api().put(NUMBERING, Map.of("prefix", "OL-", "width", 5, "version", 0), OWNER_A, ORG_A);
        long studentVersion =
                calls.get(student(studentId), OWNER_A, ORG_A).get("version").asLong();
        calls.api().delete(student(studentId) + "?version=" + studentVersion, OWNER_A, ORG_A);

        for (String action : List.of(
                "student.updated",
                "student.archived",
                "student.restored",
                "student.establishmentChanged",
                "guardian.updated",
                "studentNumbering.updated",
                "student.deleted")) {
            assertThat(rows(action))
                    .as(action)
                    .singleElement()
                    .satisfies(row -> assertThat(row.get("outcome")).isEqualTo("ok"));
        }
        assertThat(rows("guardian.created")).hasSize(2);
        assertThat(rows("guardian.deleted")).hasSize(2); // removed + cascade with the family
        assertThat(rows("guardian.deleted"))
                .allSatisfy(row -> assertThat(row.get("context_id")).isEqualTo(familyId));
        assertThat(rows("family.updated"))
                .singleElement()
                .satisfies(row -> assertThat(row.get("reason")).isEqualTo("address"));
        assertThat(rows("family.deleted")).singleElement();
        assertThat(rows("studentNumbering.updated").get(0).get("target_id")).isEqualTo(ORG_A);
        assertNoPersonalData();
    }

    // AC-31: a refused write (scope 403) writes a denied row; a 409 writes an error row with its code
    @Test
    void failures_deniedAndError_surviveRollback() {
        calls.register(
                registration(
                        PHONE,
                        studentInput("Ben Salah", "Yassine", "بن صالح", "ياسين", "2016-03-14", ESTABLISHMENT_A2)),
                SECRETARY_A1,
                ORG_A);
        assertThat(rows("student.created")).singleElement().satisfies(row -> {
            assertThat(row.get("outcome")).isEqualTo("denied");
            assertThat(row.get("error_code")).isEqualTo("auth.forbidden");
        });

        calls.registered(
                registration(PHONE, studentInput("Ben Salah", "Yassine", null, null, "2016-03-14", ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);
        calls.register(
                registration(PHONE, studentInput("Autre", "Enfant", null, null, null, ESTABLISHMENT_A1)),
                OWNER_A,
                ORG_A);

        assertThat(rows("student.created"))
                .extracting(row -> row.get("outcome") + "/" + row.get("error_code"))
                .containsExactly("denied/auth.forbidden", "ok/null", "error/guardian.phoneInUse");
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM student")
                        .query(Long.class)
                        .single()))
                .isEqualTo(1);
        assertNoPersonalData();
    }

    /** No audit row contains a name, phone, email, birth date, matricule or notes of the tests. */
    private void assertNoPersonalData() {
        List<String> forbidden = List.of(
                "Ben Salah",
                "Yassine",
                "بن صالح",
                "ياسين",
                "Testeur",
                "Tonton",
                "Oncle",
                "29777001",
                "29777002",
                "oncle@",
                "2016-03-14",
                "00001",
                "Notes privées",
                "Oliviers");
        for (Map<String, Object> row : fixture.auditRows()) {
            String text = row.toString();
            for (String value : forbidden) {
                assertThat(text).as("audit row").doesNotContain(value);
            }
        }
    }
}
