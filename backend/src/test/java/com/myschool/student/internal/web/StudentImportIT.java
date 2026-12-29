package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.CatalogIds;
import com.myschool.testsupport.EnrollmentTestData;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.Workbooks;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-109: preview, save, list and undo of an Excel import. Invented people. */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentImportIT {

    private static final String PHONE = "+21629700001";
    private static final String OTHER_PHONE = "+21629700002";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private EnrollmentTestData school;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        school = new EnrollmentTestData(fixture);
    }

    // ------------------------------------------------------------------------------- requests

    private static String imports(UUID establishment) {
        return "/api/v1/establishments/" + establishment + "/student-imports";
    }

    private MvcTestResult preview(byte[] file, UUID establishment, TestUser user, UUID tenant) {
        return mvc.post()
                .uri("/api/v1/establishments/" + establishment + "/student-import-previews")
                .multipart()
                .file(new MockMultipartFile("file", "C:\\listes\\eleves.xlsx", "application/octet-stream", file))
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant))
                .exchange();
    }

    private MvcTestResult preview(byte[] file) {
        return preview(file, ESTABLISHMENT_A1, SECRETARY_A1, ORG_A);
    }

    private static Map<String, Object> child(String first, String last) {
        Map<String, Object> child = new LinkedHashMap<>();
        child.put("firstNameAr", first);
        child.put("lastNameAr", last);
        child.put("gender", "MALE");
        return child;
    }

    private static Map<String, Object> family(String father, String last, String phone, Object... students) {
        Map<String, Object> guardian = new LinkedHashMap<>();
        guardian.put("firstNameAr", father);
        guardian.put("lastNameAr", last);
        guardian.put("phone", phone);
        Map<String, Object> family = new LinkedHashMap<>();
        family.put("guardian", guardian);
        family.put("addressText", "أريانة");
        family.put("students", List.of(students));
        return family;
    }

    private static Map<String, Object> request(Object... families) {
        Map<String, Object> request = new LinkedHashMap<>();
        request.put("fileName", "eleves.xlsx");
        request.put("families", List.of(families));
        return request;
    }

    private MvcTestResult save(Map<String, Object> request) {
        return calls.api().post(imports(ESTABLISHMENT_A1), request, SECRETARY_A1, ORG_A);
    }

    private JsonNode saved(Map<String, Object> request) {
        MvcTestResult result = save(request);
        assertThat(result).as("%s", Json.body(result)).hasStatus(HttpStatus.CREATED);
        return Json.body(result);
    }

    private MvcTestResult undo(JsonNode item, TestUser user) {
        return calls.api()
                .post(imports(ESTABLISHMENT_A1) + "/" + item.get("id").asString() + "/undo", null, user, ORG_A);
    }

    private long count(String table) {
        return school.count("SELECT count(*) FROM " + table);
    }

    private UUID studentNamed(String firstNameAr) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT id FROM student WHERE first_name_ar = ?")
                .param(firstNameAr)
                .query(UUID.class)
                .single());
    }

    // -------------------------------------------------------------------------------- preview

    // AC-1..AC-8: rows, known family, duplicates; nothing stored
    @Test
    void preview_schoolFile_storesNothing() {
        saved(request(family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"))));
        long students = count("student");

        MvcTestResult result = preview(Workbooks.of(List.of(
                Workbooks.HEADER,
                Workbooks.student("ياسين محمد الزواري", "أريانة", "ذكر", "29700001/29118603"),
                Workbooks.student("لينا محمد الزواري", "أريانة", "أنثي", 29700001),
                Workbooks.student("محمد أمين علي العياري", null, "ذكر", null),
                Workbooks.student("محمد أمين علي العياري", null, "ذكر", null),
                List.of("سبتمبر"))));

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        assertThat(body.get("fileName").asString()).isEqualTo("eleves.xlsx");
        assertThat(body.get("rows")).hasSize(4);
        JsonNode first = body.get("rows").get(0);
        assertThat(first.get("fatherNameAr").asString()).isEqualTo("محمد");
        assertThat(first.get("phones")).hasSize(2);
        assertThat(first.get("knownFamily").get("children")).hasSize(1);
        assertThat(first.get("possibleDuplicate").asBoolean()).isTrue();
        assertThat(body.get("rows").get(1).get("possibleDuplicate").asBoolean()).isFalse();
        assertThat(body.get("rows").get(2).get("nameUncertain").asBoolean()).isTrue();
        // the same line twice in the file
        assertThat(body.get("rows").get(2).get("possibleDuplicate").asBoolean()).isFalse();
        assertThat(body.get("rows").get(3).get("possibleDuplicate").asBoolean()).isTrue();
        assertThat(body.get("ignoredRows").get(0).get("text").asString()).isEqualTo("سبتمبر");
        assertThat(count("student")).isEqualTo(students);
        assertThat(count("student_import")).isEqualTo(1);
    }

    // AC-1: clear refusals
    @Test
    void preview_unreadableFile_400() {
        assertThat(StudentCalls.errors(preview("nom;prenom".getBytes()))).containsExactly("file:import.notXlsx");
        assertThat(StudentCalls.errors(preview(Workbooks.of(List.of(List.of("Nom", "Tel"))))))
                .containsExactly("file:import.noNameColumn");
        assertThat(StudentCalls.errors(preview(Workbooks.of(List.of(Workbooks.HEADER)))))
                .containsExactly("file:import.empty");
    }

    // ----------------------------------------------------------------------------------- save

    // AC-7, AC-10, decisions 2 and 3
    @Test
    void create_familiesStudentsAndGaps() {
        Map<String, Object> brothers =
                family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"), child("آدم", "الزواري"));
        @SuppressWarnings("unchecked")
        Map<String, Object> father = (Map<String, Object>) brothers.get("guardian");
        father.put("secondPhone", "29 118 603");

        JsonNode item = saved(request(brothers, family("كمال", "الساسي", null, child("ريان", "الساسي"))));

        assertThat(item.get("studentCount").asInt()).isEqualTo(3);
        assertThat(item.get("newFamilyCount").asInt()).isEqualTo(2);
        assertThat(item.get("withoutPhoneCount").asInt()).isEqualTo(1);
        JsonNode yassine = calls.get(StudentCalls.student(studentNamed("ياسين")), SECRETARY_A1, ORG_A);
        assertThat(yassine.get("matricule").asString()).isEqualTo("00001");
        assertThat(yassine.get("family").get("siblings")).hasSize(1);
        assertThat(yassine.get("family").get("addressText").asString()).isEqualTo("أريانة");
        JsonNode guardian = yassine.get("family").get("guardians").get(0);
        assertThat(guardian.get("relationship").asString()).isEqualTo("FATHER");
        assertThat(guardian.get("secondPhone").asString()).isEqualTo("+21629118603");
        assertThat(yassine.get("documentGaps").toString()).contains("NAME_FR").doesNotContain("PHONE");
        assertThat(calls.get(StudentCalls.student(studentNamed("ريان")), SECRETARY_A1, ORG_A)
                        .get("documentGaps")
                        .toString())
                .contains("PHONE");
        // the second number is searched and known to the lookup
        assertThat(calls.get(StudentCalls.STUDENTS + "?q=29118603", SECRETARY_A1, ORG_A)
                        .get("content"))
                .hasSize(2);
        assertThat(Json.body(calls.api().post(StudentCalls.LOOKUPS, Map.of("phone", "29 118 603"), SECRETARY_A1, ORG_A))
                        .get("found")
                        .asBoolean())
                .isTrue();
        assertThat(fixture.auditRows("studentImport.created")).hasSize(1);
        assertThat(fixture.auditRows("student.created")).hasSize(3);
        // the next registration takes the next number
        assertThat(calls.registerSimple("Testeur", "Enfant", "20 000 999", ESTABLISHMENT_A1, SECRETARY_A1, ORG_A)
                        .get("matricule")
                        .asString())
                .isEqualTo("00004");
    }

    // AC-8: joins a known family, which does not change
    @Test
    void create_existingFamily_joined() {
        saved(request(family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"))));
        UUID familyId = UUID.fromString(calls.get(StudentCalls.student(studentNamed("ياسين")), OWNER_A, ORG_A)
                .get("family")
                .get("id")
                .asString());

        JsonNode item =
                saved(request(Map.of("existingFamilyId", familyId, "students", List.of(child("لينا", "الزواري")))));

        assertThat(item.get("joinedFamilyCount").asInt()).isEqualTo(1);
        assertThat(item.get("newFamilyCount").asInt()).isZero();
        assertThat(count("family")).isEqualTo(1);
        assertThat(count("guardian")).isEqualTo(1);
    }

    // AC-9
    @Test
    void create_withPlacement_enrolledAndWarned() {
        UUID year = school.runningYear(ORG_A, ESTABLISHMENT_A1);
        UUID level = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_1, "1B");
        UUID schoolClass = school.schoolClass(ORG_A, ESTABLISHMENT_A1, year, level, "1B1", 1);
        Map<String, Object> request =
                request(family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"), child("آدم", "الزواري")));
        request.put("placement", EnrollmentTestData.place(level, schoolClass));

        MvcTestResult warned = save(request);
        assertProblem(warned, HttpStatus.CONFLICT, "class.overCapacity");
        assertThat(Json.body(warned).get("studentsAfter").asInt()).isEqualTo(2);
        assertThat(count("student")).isZero();

        request.put("confirmOverCapacity", true);
        JsonNode item = saved(request);
        assertThat(count("enrollment")).isEqualTo(2);
        assertThat(undo(item, DIRECTOR_A1)).hasStatus(HttpStatus.OK);
        assertThat(count("enrollment")).isZero();
    }

    // IMP-008: the birth date is read, saved with the student, and checked as on the form
    @Test
    void birthDate_previewedSavedAndChecked() {
        JsonNode rows = Json.body(preview(Workbooks.of(List.of(
                        java.util.Arrays.asList("الاسم و اللقب", "تاريخ الولادة"),
                        java.util.Arrays.asList("ياسين محمد الزواري", LocalDate.of(2018, 9, 5)),
                        java.util.Arrays.asList("لينا محمد الزواري", "31/02/2017")))))
                .get("rows");
        assertThat(rows.get(0).get("birthDate").asString()).isEqualTo("2018-09-05");
        assertThat(rows.get(1).get("birthDate").asString()).isEqualTo("31/02/2017");

        Map<String, Object> child = new LinkedHashMap<>(child("ياسين", "الزواري"));
        child.put("birthDate", "2018-09-05");
        saved(request(family("محمد", "الزواري", PHONE, child)));
        JsonNode student = calls.get(StudentCalls.student(studentNamed("ياسين")), SECRETARY_A1, ORG_A);
        assertThat(student.get("birthDate").asString()).isEqualTo("2018-09-05");
        assertThat(student.get("documentGaps").toString()).doesNotContain("BIRTH_DATE");

        Map<String, Object> old = new LinkedHashMap<>(child("آدم", "الساسي"));
        old.put("birthDate", "1950-01-01");
        assertThat(StudentCalls.errors(save(request(family("كمال", "الساسي", OTHER_PHONE, old)))))
                .containsExactly("families[0].students[0].birthDate:student.birthDateOutOfRange");
    }

    // AC-5, AC-10: every field is checked, nothing saved
    @Test
    void create_invalidFields_400_nothingSaved() {
        MvcTestResult result = save(request(
                family("محمد", "الزواري", PHONE, child("ياسين", "الزواري")),
                family("علي", "الشعري", "29 700 001", child("Yassine", "الشعري")),
                family("", "حداد", "123", child("نور", "حداد"))));

        assertThat(StudentCalls.errors(result))
                .containsExactlyInAnyOrder(
                        "families[1].guardian.phone:guardian.phoneInUse",
                        "families[1].students[0].firstNameAr:person.arabicOnly",
                        "families[2].guardian.firstNameAr:person.firstNameMissing",
                        "families[2].guardian.phone:phone.invalid");
        assertThat(count("student")).isZero();
        assertThat(count("student_import")).isZero();
    }

    // AC-8: saved by someone else since the preview
    @Test
    void create_sameFileTwice_409_thenConfirmed() {
        Map<String, Object> request = request(
                family("محمد", "الزواري", PHONE, child("ياسين", "الزواري")),
                family("كمال", "الساسي", null, child("ريان", "الساسي")));
        saved(request);

        MvcTestResult again = save(request);

        assertProblem(again, HttpStatus.CONFLICT, "import.changed");
        assertThat(StudentCalls.errors(again))
                .containsExactlyInAnyOrder(
                        "families[0].guardian.phone:guardian.phoneInUse",
                        "families[0].students[0]:student.possibleDuplicate",
                        "families[1].students[0]:student.possibleDuplicate");
        Map<String, Object> confirmed = child("ريان", "الساسي");
        confirmed.put("confirmDuplicate", true);
        saved(request(family("كمال", "الساسي", null, confirmed)));
    }

    @Test
    void create_concurrently_oneWins() throws Exception {
        Map<String, Object> request = request(family("كمال", "الساسي", null, child("ريان", "الساسي")));
        CyclicBarrier start = new CyclicBarrier(2);
        List<Integer> statuses = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                results.add(pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return save(request).getResponse().getStatus();
                }));
            }
            for (Future<Integer> result : results) {
                statuses.add(result.get(30, TimeUnit.SECONDS));
            }
        }
        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(count("student")).isEqualTo(1);
    }

    // ------------------------------------------------------------------------------ list, undo

    // F-105 AC-34, AC-36 (gap 1): credit does not refuse the undo; the family that paid stays, without a student
    @Test
    void undo_familyWithPayment_staysWithoutStudent() {
        school.runningYear(ORG_A, ESTABLISHMENT_A1);
        JsonNode item = saved(request(
                family("محمد", "الزواري", PHONE, child("ياسين", "الزواري")),
                family("كمال", "الساسي", null, child("ريان", "الساسي"))));
        UUID familyId = UUID.fromString(calls.get(StudentCalls.student(studentNamed("ياسين")), OWNER_A, ORG_A)
                .get("family")
                .get("id")
                .asString());
        assertThat(calls.api()
                        .post(
                                "/api/v1/establishments/" + ESTABLISHMENT_A1 + "/payments",
                                Map.of(
                                        "idempotencyKey",
                                        UUID.randomUUID(),
                                        "familyId",
                                        familyId,
                                        "payerGuardianId",
                                        new com.myschool.testsupport.StudentTestData(fixture).primaryGuardian(familyId),
                                        "paymentDate",
                                        EnrollmentTestData.TODAY,
                                        "means",
                                        List.of(Map.of("method", "CASH", "amount", "50.000")),
                                        "sharing",
                                        List.of()),
                                SECRETARY_A1,
                                ORG_A))
                .hasStatus(HttpStatus.CREATED);

        assertThat(undo(item, DIRECTOR_A1)).hasStatus(HttpStatus.OK);

        assertThat(count("student")).isZero();
        assertThat(count("family")).isEqualTo(1);
        assertThat(count("guardian")).isEqualTo(1);
        assertThat(count("payment")).isEqualTo(1);
        assertThat(fixture.auditRows("family.deleted")).hasSize(1);
    }

    // AC-11, AC-12
    @Test
    void undo_deletesWhatItCreated_onlyOnce() {
        JsonNode first = saved(request(family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"))));
        UUID familyId = UUID.fromString(calls.get(StudentCalls.student(studentNamed("ياسين")), OWNER_A, ORG_A)
                .get("family")
                .get("id")
                .asString());
        JsonNode second = saved(request(
                Map.of("existingFamilyId", familyId, "students", List.of(child("لينا", "الزواري"))),
                family("كمال", "الساسي", null, child("ريان", "الساسي"))));

        assertProblem(undo(second, SECRETARY_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        // the first import's family has a new child since
        assertProblem(undo(first, DIRECTOR_A1), HttpStatus.CONFLICT, "import.changedSince");
        assertThat(undo(second, DIRECTOR_A1)).hasStatus(HttpStatus.OK);
        assertThat(count("student")).isEqualTo(1);
        assertThat(count("family")).isEqualTo(1);
        assertProblem(undo(second, DIRECTOR_A1), HttpStatus.CONFLICT, "import.alreadyUndone");
        assertThat(undo(first, DIRECTOR_A1)).hasStatus(HttpStatus.OK);
        assertThat(count("guardian")).isZero();

        JsonNode page = calls.get(imports(ESTABLISHMENT_A1), DIRECTOR_A1, ORG_A);
        assertThat(page.get("content")).hasSize(2);
        assertThat(page.get("content").get(0).get("id").asString())
                .isEqualTo(second.get("id").asString());
        assertThat(page.get("content").get(0).get("undoneAt").isNull()).isFalse();
        assertThat(page.get("content").get(0).get("canUndo").asBoolean()).isFalse();
        assertThat(page.get("content").get(0).get("createdBy").asString()).isEqualTo("Secretary A1");
    }

    // AC-12: any change since refuses the undo
    @Test
    void undo_afterAChange_409() {
        JsonNode item = saved(request(family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"))));
        UUID student = studentNamed("ياسين");
        assertThat(calls.api()
                        .patch(
                                StudentCalls.student(student),
                                Map.of("version", 0, "birthDate", "2016-03-14"),
                                SECRETARY_A1,
                                ORG_A))
                .hasStatus(HttpStatus.OK);

        assertProblem(undo(item, DIRECTOR_A1), HttpStatus.CONFLICT, "import.changedSince");
        assertThat(count("student")).isEqualTo(1);
    }

    @Test
    void undo_afterPlacedInAClass_409() {
        JsonNode item = saved(request(family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"))));
        UUID year = school.runningYear(ORG_A, ESTABLISHMENT_A1);
        UUID level = school.level(ORG_A, ESTABLISHMENT_A1, year, CatalogIds.PRIMARY_1, "1B");
        school.enrolled(ORG_A, studentNamed("ياسين"), ESTABLISHMENT_A1, year, level, null, EnrollmentTestData.TODAY);

        assertProblem(undo(item, DIRECTOR_A1), HttpStatus.CONFLICT, "import.changedSince");
    }

    // decision 2: such a guardian can be edited and get a phone, but never lose one
    @Test
    void guardianWithoutPhone_editable() {
        saved(request(family("كمال", "الساسي", null, child("ريان", "الساسي"))));
        JsonNode family = calls.get(StudentCalls.student(studentNamed("ريان")), SECRETARY_A1, ORG_A)
                .get("family");
        String uri = StudentCalls.guardian(
                StudentCalls.id(family, "id"),
                StudentCalls.id(family.get("guardians").get(0), "id"));
        Map<String, Object> rename = new LinkedHashMap<>();
        rename.put("version", 0);
        rename.put("lastNameFr", "Sassi");
        rename.put("firstNameFr", "Kamel");
        rename.put("phone", null);

        assertThat(calls.api().patch(uri, rename, SECRETARY_A1, ORG_A)).hasStatus(HttpStatus.OK);
        assertThat(calls.api().patch(uri, Map.of("version", 1, "phone", OTHER_PHONE), SECRETARY_A1, ORG_A))
                .hasStatus(HttpStatus.OK);
        rename.put("version", 2);
        assertThat(StudentCalls.errors(calls.api().patch(uri, rename, SECRETARY_A1, ORG_A)))
                .containsExactly("phone:guardian.phoneRequiredForPrimary");
    }

    // ------------------------------------------------------------------------------ isolation

    // AC-13: another tenant and another establishment see and change nothing
    @Test
    void otherTenantOrEstablishment_nothing() {
        JsonNode item = saved(request(family("محمد", "الزواري", PHONE, child("ياسين", "الزواري"))));
        UUID familyId = UUID.fromString(calls.get(StudentCalls.student(studentNamed("ياسين")), OWNER_A, ORG_A)
                .get("family")
                .get("id")
                .asString());
        byte[] file = Workbooks.of(
                List.of(Workbooks.HEADER, Workbooks.student("ياسين محمد الزواري", "أريانة", "ذكر", 29700001)));

        // B: A's phone, family and student are unknown
        JsonNode row = Json.body(preview(file, ESTABLISHMENT_B1, OWNER_B, ORG_B))
                .get("rows")
                .get(0);
        assertThat(row.get("knownFamily").isNull()).isTrue();
        assertThat(row.get("possibleDuplicate").asBoolean()).isFalse();
        assertThat(StudentCalls.errors(calls.api()
                        .post(
                                imports(ESTABLISHMENT_B1),
                                request(Map.of(
                                        "existingFamilyId", familyId, "students", List.of(child("لينا", "الزواري")))),
                                OWNER_B,
                                ORG_B)))
                .containsExactly("families[0].existingFamilyId:family.notFound");
        assertProblem(
                calls.api()
                        .post(
                                imports(ESTABLISHMENT_B1) + "/" + item.get("id").asString() + "/undo",
                                null,
                                OWNER_B,
                                ORG_B),
                HttpStatus.NOT_FOUND,
                "import.notFound");
        // the owner of A through another establishment
        assertProblem(
                calls.api()
                        .post(
                                imports(ESTABLISHMENT_A2) + "/" + item.get("id").asString() + "/undo",
                                null,
                                OWNER_A,
                                ORG_A),
                HttpStatus.NOT_FOUND,
                "import.notFound");
        assertProblem(preview(file, ESTABLISHMENT_A2, SECRETARY_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(preview(file, ESTABLISHMENT_A1, ACCOUNTANT_A1, ORG_A), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertThat(count("student")).isEqualTo(1);
    }

    // AC-14
    @Test
    void threeThousandRows_withinBudget() {
        List<List<Object>> rows = new ArrayList<>(List.of(Workbooks.HEADER));
        List<Object> families = new ArrayList<>();
        String[] letters = "ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي".split(" ");
        for (int i = 0; i < 2_990; i++) {
            String name = "ا" + letters[i % 28] + letters[(i / 28) % 28] + letters[(i / 784) % 28];
            String phone = "+21650" + "%06d".formatted(i);
            rows.add(Workbooks.student(name + " محمد الزواري", "أريانة", "ذكر", phone));
            families.add(family("محمد", "الزواري", phone, child(name, "الزواري")));
        }
        byte[] file = Workbooks.of(rows);

        long start = System.nanoTime();
        assertThat(preview(file)).hasStatus(HttpStatus.OK);
        long previewed = System.nanoTime();
        saved(request(families.toArray()));
        long end = System.nanoTime();

        System.out.println("StudentImportIT preview_ms=" + (previewed - start) / 1_000_000 + " save_ms="
                + (end - previewed) / 1_000_000);
        assertThat((previewed - start) / 1_000_000_000).isLessThan(10);
        assertThat((end - previewed) / 1_000_000_000).isLessThan(30);
        assertThat(count("student")).isEqualTo(2_990);
    }
}
