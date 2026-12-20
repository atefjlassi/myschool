package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StudentCalls.NUMBERING;
import static com.myschool.testsupport.StudentCalls.errors;
import static com.myschool.testsupport.StudentCalls.family;
import static com.myschool.testsupport.StudentCalls.id;
import static com.myschool.testsupport.StudentCalls.student;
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
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/**
 * F-102 AC-12, AC-21..AC-27, design 6.6, 6.7, 6.9, 5: edit, archive/restore, move, establishment change,
 * delete (student and family), matricule settings.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentLifecycleIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private StudentTestData data;
    private UUID familyId;
    private UUID studentId;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        data = new StudentTestData(fixture);
        JsonNode created = calls.registerSimple(
                "Testeur", "Enfant", StudentTestData.nextPhone(), ESTABLISHMENT_A1, OWNER_A, ORG_A);
        familyId = id(created, "familyId");
        studentId = id(created, "studentId");
    }

    @AfterEach
    void dropReferencingTable() {
        fixture.asOwner(() -> fixture.owner()
                .sql("DROP TABLE IF EXISTS test_student_reference")
                .update());
    }

    private long version() {
        return calls.get(student(studentId), OWNER_A, ORG_A).get("version").asLong();
    }

    // AC-21: merge PATCH (absent unchanged, null clears), final state validated, stale version -> 409
    @Test
    void update_merge_validation_conflict() {
        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("version", version());
        patch.put("lastNameAr", "المختبر");
        patch.put("firstNameAr", "طفل");
        patch.put("notes", "  Aime le dessin ");
        MvcTestResult updated = calls.api().patch(student(studentId), patch, SECRETARY_A1, ORG_A);
        assertThat(updated).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(updated);
        assertThat(body.get("lastNameFr").asString()).isEqualTo("Testeur");
        assertThat(body.get("lastNameAr").asString()).isEqualTo("المختبر");
        assertThat(body.get("notes").asString()).isEqualTo("Aime le dessin");

        Map<String, Object> clearAll = new LinkedHashMap<>();
        clearAll.put("version", body.get("version").asLong());
        clearAll.put("lastNameFr", null);
        clearAll.put("firstNameFr", null);
        clearAll.put("lastNameAr", null);
        clearAll.put("firstNameAr", null);
        assertThat(errors(calls.api().patch(student(studentId), clearAll, SECRETARY_A1, ORG_A)))
                .containsExactly("lastNameFr:person.nameMissing");

        assertProblem(
                calls.api().patch(student(studentId), Map.of("version", 0, "notes", "x"), SECRETARY_A1, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
    }

    // AC-26: matricule change by SECRETARY -> 403; by DIRECTOR ok; the old value stays reserved
    @Test
    void update_matricule_rights_andReservation() {
        assertProblem(
                calls.api()
                        .patch(
                                student(studentId),
                                Map.of("version", version(), "matricule", "X-1"),
                                SECRETARY_A1,
                                ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        MvcTestResult changed = calls.api()
                .patch(student(studentId), Map.of("version", version(), "matricule", "X-1"), DIRECTOR_A1, ORG_A);
        assertThat(Json.body(changed).get("matricule").asString()).isEqualTo("X-1");

        // 00001 stays reserved for this student: a new registration gets 00002, a manual 00001 is in use
        JsonNode next =
                calls.registerSimple("Autre", "Enfant", StudentTestData.nextPhone(), ESTABLISHMENT_A1, OWNER_A, ORG_A);
        assertThat(next.get("matricule").asString()).isEqualTo("00002");
        MvcTestResult taken = calls.api()
                .patch(student(id(next, "studentId")), Map.of("version", 0, "matricule", "00001"), OWNER_A, ORG_A);
        assertProblem(taken, HttpStatus.CONFLICT, "student.matriculeInUse");
        assertThat(errors(taken)).containsExactly("matricule:student.matriculeInUse");
        // changed back by the same student: accepted
        assertThat(calls.api()
                        .patch(student(studentId), Map.of("version", version(), "matricule", "00001"), OWNER_A, ORG_A))
                .hasStatus(HttpStatus.OK);
    }

    // AC-22: archive (date rules, reason), invalid status 409, restore OWNER/DIRECTOR only; edit while archived ok
    @Test
    void archive_restore() {
        LocalDate today = LocalDate.now(ZoneId.of("Africa/Tunis"));
        MvcTestResult future = calls.api()
                .post(
                        student(studentId) + "/archive",
                        Map.of(
                                "version",
                                version(),
                                "archivedOn",
                                today.plusDays(1).toString(),
                                "reason",
                                "LEFT"),
                        SECRETARY_A1,
                        ORG_A);
        assertThat(errors(future)).containsExactly("archivedOn:student.archiveDateInFuture");

        MvcTestResult archived = calls.api()
                .post(
                        student(studentId) + "/archive",
                        Map.of("version", version(), "archivedOn", today.toString(), "reason", "TRANSFERRED"),
                        SECRETARY_A1,
                        ORG_A);
        assertThat(archived).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(archived);
        assertThat(body.get("status").asString()).isEqualTo("ARCHIVED");
        assertThat(body.get("archiveReason").asString()).isEqualTo("TRANSFERRED");
        // SECRETARY: may edit an archived student, may not restore it
        assertThat(body.get("allowedActions"))
                .extracting(JsonNode::asString)
                .contains("EDIT")
                .doesNotContain("ARCHIVE", "RESTORE");
        assertProblem(
                calls.api()
                        .post(
                                student(studentId) + "/archive",
                                Map.of("version", version(), "archivedOn", today.toString(), "reason", "LEFT"),
                                SECRETARY_A1,
                                ORG_A),
                HttpStatus.CONFLICT,
                "student.invalidStatus");
        assertThat(calls.api()
                        .patch(student(studentId), Map.of("version", version(), "notes", "x"), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.OK);
        assertProblem(
                calls.api().post(student(studentId) + "/restore", Map.of("version", version()), SECRETARY_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");

        MvcTestResult restored =
                calls.api().post(student(studentId) + "/restore", Map.of("version", version()), DIRECTOR_A1, ORG_A);
        assertThat(Json.body(restored).get("status").asString()).isEqualTo("ACTIVE");
        assertThat(Json.body(restored).get("archivedOn").isNull()).isTrue();
        assertProblem(
                calls.api().post(student(studentId) + "/restore", Map.of("version", version()), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "student.invalidStatus");
    }

    // AC-30: ACCOUNTANT reads but every write is 403
    @Test
    void accountant_readsButCannotWrite() {
        JsonNode detail = calls.get(student(studentId), ACCOUNTANT_A1, ORG_A);
        assertThat(detail.get("allowedActions")).isEmpty();
        assertProblem(
                calls.api().patch(student(studentId), Map.of("version", version()), ACCOUNTANT_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-12: move to a visible family; invisible target -> 404; same family -> 400; emptied family remains
    @Test
    void moveToFamily() {
        UUID target = data.family(ORG_A);
        data.student(ORG_A, target, ESTABLISHMENT_A1, "T-1");
        UUID invisible = data.family(ORG_A);
        data.student(ORG_A, invisible, ESTABLISHMENT_A2, "T-2");

        assertProblem(
                calls.api()
                        .post(
                                student(studentId) + "/move-family",
                                Map.of("version", version(), "targetFamilyId", invisible),
                                DIRECTOR_A1,
                                ORG_A),
                HttpStatus.NOT_FOUND,
                "family.notFound");
        assertThat(errors(calls.api()
                        .post(
                                student(studentId) + "/move-family",
                                Map.of("version", version(), "targetFamilyId", familyId),
                                DIRECTOR_A1,
                                ORG_A)))
                .containsExactly("targetFamilyId:validation.invalid");

        MvcTestResult moved = calls.api()
                .post(
                        student(studentId) + "/move-family",
                        Map.of("version", version(), "targetFamilyId", target),
                        DIRECTOR_A1,
                        ORG_A);
        assertThat(Json.body(moved).get("family").get("id").asString()).isEqualTo(target.toString());
        // the emptied family remains, visible to the OWNER only, deletable by the OWNER
        JsonNode emptied = calls.get(family(familyId), OWNER_A, ORG_A);
        assertThat(emptied.get("studentCount").asInt()).isZero();
        assertThat(emptied.get("allowedActions")).extracting(JsonNode::asString).contains("DELETE");
        assertProblem(calls.api().get(family(familyId), DIRECTOR_A1, ORG_A), HttpStatus.NOT_FOUND, "family.notFound");
        assertThat(calls.api()
                        .delete(
                                family(familyId) + "?version="
                                        + emptied.get("version").asLong(),
                                OWNER_A,
                                ORG_A))
                .hasStatus(HttpStatus.NO_CONTENT);
        assertThat(count("guardian WHERE family_id = '" + familyId + "'")).isZero();
    }

    // AC-24: OWNER changes the establishment; a wide-key reference makes it 409 student.inUse
    @Test
    void changeEstablishment() {
        MvcTestResult changed = calls.api()
                .post(
                        student(studentId) + "/change-establishment",
                        Map.of("version", version(), "establishmentId", ESTABLISHMENT_A2),
                        OWNER_A,
                        ORG_A);
        assertThat(Json.body(changed).get("establishment").get("id").asString()).isEqualTo(ESTABLISHMENT_A2.toString());
        assertProblem(
                calls.api().get(student(studentId), DIRECTOR_A1, ORG_A), HttpStatus.NOT_FOUND, "student.notFound");

        createReferencingTable();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO test_student_reference VALUES (?, ?, ?)")
                .params(ORG_A, ESTABLISHMENT_A2, studentId)
                .update());
        assertProblem(
                calls.api()
                        .post(
                                student(studentId) + "/change-establishment",
                                Map.of("version", version(), "establishmentId", ESTABLISHMENT_A1),
                                OWNER_A,
                                ORG_A),
                HttpStatus.CONFLICT,
                "student.inUse");
    }

    // AC-23: delete the last student -> its family goes too; matricule never reissued
    @Test
    void delete_lastStudent_familyDeleted_matriculeNotReissued() {
        MvcTestResult deleted = calls.api().delete(student(studentId) + "?version=" + version(), DIRECTOR_A1, ORG_A);

        assertThat(deleted).hasStatus(HttpStatus.OK);
        assertThat(Json.body(deleted).get("familyDeleted").asBoolean()).isTrue();
        assertThat(count("family")).isZero();
        assertThat(count("guardian")).isZero();
        JsonNode next =
                calls.registerSimple("Autre", "Enfant", StudentTestData.nextPhone(), ESTABLISHMENT_A1, OWNER_A, ORG_A);
        assertThat(next.get("matricule").asString()).isEqualTo("00002");
    }

    // AC-23: a sibling keeps the family; a referenced student -> 409 student.inUse; SECRETARY -> 403
    @Test
    void delete_siblingKeepsFamily_referenced409() {
        data.student(ORG_A, familyId, ESTABLISHMENT_A1, "S-2");
        assertProblem(
                calls.api().delete(student(studentId) + "?version=" + version(), SECRETARY_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        createReferencingTable();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO test_student_reference VALUES (?, ?, ?)")
                .params(ORG_A, ESTABLISHMENT_A1, studentId)
                .update());
        assertProblem(
                calls.api().delete(student(studentId) + "?version=" + version(), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "student.inUse");
        fixture.asOwner(
                () -> fixture.owner().sql("DELETE FROM test_student_reference").update());

        MvcTestResult deleted = calls.api().delete(student(studentId) + "?version=" + version(), OWNER_A, ORG_A);
        assertThat(Json.body(deleted).get("familyDeleted").asBoolean()).isFalse();
        assertThat(count("family")).isEqualTo(1);
    }

    // AC-23, Gate 1b: a family with a student cannot be deleted (409 family.inUse); DIRECTOR -> 403 (gate)
    @Test
    void deleteFamily_withStudent409() {
        long familyVersion =
                calls.get(family(familyId), OWNER_A, ORG_A).get("version").asLong();
        assertProblem(
                calls.api().delete(family(familyId) + "?version=" + familyVersion, OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "family.inUse");
        assertProblem(
                calls.api().delete(family(familyId) + "?version=" + familyVersion, DIRECTOR_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-27: settings GET (OWNER, DIRECTOR), PUT (OWNER), preview, invalid prefix, version conflict
    @Test
    void numbering_settings() {
        JsonNode settings = calls.get(NUMBERING, DIRECTOR_A1, ORG_A);
        assertThat(settings.get("prefix").asString()).isEmpty();
        assertThat(settings.get("width").asInt()).isEqualTo(5);
        assertThat(settings.get("nextMatricule").asString()).isEqualTo("00002");

        MvcTestResult updated = calls.api()
                .put(
                        NUMBERING,
                        Map.of(
                                "prefix",
                                "OL-",
                                "width",
                                4,
                                "version",
                                settings.get("version").asLong()),
                        OWNER_A,
                        ORG_A);
        assertThat(updated).hasStatus(HttpStatus.OK);
        assertThat(Json.body(updated).get("nextMatricule").asString()).isEqualTo("OL-0002");
        assertThat(calls.registerSimple(
                                "Autre", "Enfant", StudentTestData.nextPhone(), ESTABLISHMENT_A1, OWNER_A, ORG_A)
                        .get("matricule")
                        .asString())
                .isEqualTo("OL-0002");

        assertThat(calls.api()
                        .put(NUMBERING, Map.of("prefix", "ol", "width", 5, "version", 1), OWNER_A, ORG_A)
                        .getResponse()
                        .getStatus())
                .isEqualTo(400);
        assertProblem(
                calls.api().put(NUMBERING, Map.of("prefix", "", "width", 5, "version", 0), OWNER_A, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        assertProblem(
                calls.api().put(NUMBERING, Map.of("prefix", "", "width", 5, "version", 1), DIRECTOR_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    /** A test-only F-103-like table referencing the wide student key (design 3.3). */
    private void createReferencingTable() {
        fixture.asOwner(() -> {
            fixture.owner()
                    .sql("CREATE TABLE test_student_reference (tenant_id uuid NOT NULL, establishment_id uuid NOT NULL,"
                            + " student_id uuid NOT NULL, FOREIGN KEY (tenant_id, establishment_id, student_id)"
                            + " REFERENCES student (tenant_id, establishment_id, id))")
                    .update();
            fixture.owner()
                    .sql("GRANT SELECT ON test_student_reference TO myschool_app")
                    .update();
            return null;
        });
    }

    private long count(String tableAndWhere) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT count(*) FROM " + tableAndWhere)
                .query(Long.class)
                .single());
    }
}
