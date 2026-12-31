package com.myschool.finance.internal.web;

import static com.myschool.testsupport.OpeningSchool.owed;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.excel.SheetReader;
import com.myschool.shared.excel.SheetRow;
import com.myschool.testsupport.ApiCalls;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.OpeningSchool;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.Workbooks;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-110 AC-23 to AC-31: the Excel file, from the download to the saved balances. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class OpeningBalanceFileIT {

    private static final String FILES = ApiCalls.establishment(ESTABLISHMENT_A1) + "/opening-balance-files";
    private static final String PREVIEWS = ApiCalls.establishment(ESTABLISHMENT_A1) + "/opening-balance-file-previews";
    private static final List<Object> TITLES = List.of(
            "Matricule",
            "Élève",
            "Classe",
            "À payer par mois",
            "Reçu en septembre 2026",
            "Reçu en octobre 2026",
            "Reçu en novembre 2026",
            "Reçu en décembre 2026",
            "Autre reste dû",
            "Payé d'avance");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private OpeningSchool opening;
    private PaymentSchool school;

    @BeforeEach
    void setUp() {
        opening = new OpeningSchool(fixture, mvc, clock).open();
        school = opening.school;
    }

    // AC-23, AC-24: the students with their price, canteen included
    @Test
    void file_holdsTheStudentsAndTheirPrice() throws Exception {
        school.subscribe(YearMonth.of(2027, 1), opening.child2);
        UUID alone = school.child(opening.familyY, "004", "Ines", "إيناس");
        school.enroll(alone, school.year, school.level2);

        MvcTestResult result = download("FR", null, DIRECTOR_A1);

        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        assertThat(result.getResponse().getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
        assertThat(result.getResponse().getHeader(HttpHeaders.CONTENT_DISPOSITION))
                .isEqualTo("attachment; filename=\"soldes-ouverture.xlsx\"");
        List<SheetRow> rows = SheetReader.read(result.getResponse().getContentAsByteArray(), 100);
        assertThat(rows.get(1).cells().values()).containsExactlyElementsOf(titles());
        assertThat(rows.subList(2, rows.size()).stream()
                        .map(row -> String.join("|", row.cells().values())))
                .containsExactly(
                        "001|Ben Salah Meriem|1B1|280",
                        "003|Ben Salah Omar|1B1|280",
                        "002|Ben Salah Yassine|1B1|370",
                        "004|Ben Salah Ines|200");
        assertThat(school.count(
                        "SELECT count(*) FROM audit_event WHERE action = 'openingBalance.fileCreated'"
                                + " AND target_id = ? AND outcome = 'ok'",
                        ESTABLISHMENT_A1))
                .isEqualTo(1);

        List<SheetRow> arabic = SheetReader.read(
                download("AR", opening.schoolClass, OWNER_A).getResponse().getContentAsByteArray(), 100);
        assertThat(arabic).hasSize(5);
        assertThat(arabic.subList(2, 5).stream().map(row -> row.cell(1)))
                .containsExactly("بن صالح عمر", "بن صالح مريم", "بن صالح ياسين");
        assertProblem(download("FR", UUID.randomUUID(), OWNER_A), HttpStatus.NOT_FOUND, "class.notFound");
    }

    // AC-25, AC-26, AC-30: the table of the spec, then saved; the same file twice never counts twice
    @Test
    void preview_exampleOfTheSpec_thenSaved() {
        byte[] file = file(
                line("001", "Ben Salah Meriem", 280, 280, 280),
                line("002", "بن صالح ياسين", 280, 280, 280, 280, 280),
                line("003", "OMAR ben-salah", 280, 280, 280, 280, 280, null, 840));

        JsonNode preview = ok(upload(file, OWNER_A));

        assertThat(preview.get("firstMonth").asString()).isEqualTo("2027-01");
        assertThat(preview.get("fileName").asString()).isEqualTo("soldes.xlsx");
        assertThat(elements(preview.get("rows")).stream().map(OpeningBalanceFileIT::summary))
                .containsExactly("3 [] OWED 560.000", "4 [] null null", "5 [] PAID_AHEAD 840.000");
        assertThat(school.count("SELECT count(*) FROM opening_balance")).isZero();

        List<Map<String, Object>> rows = elements(preview.get("rows")).stream()
                .filter(row -> !row.get("kind").isNull())
                .map(row -> OpeningSchool.row(
                        UUID.fromString(row.get("student").get("id").asString()),
                        null,
                        row.get("kind").asString(),
                        row.get("amount").asString()))
                .toList();
        JsonNode saved = ok(school.api.put(OpeningSchool.URI, Map.of("source", "EXCEL", "rows", rows), OWNER_A, ORG_A));
        assertThat(saved.get("owed").asInt()).isEqualTo(1);
        assertThat(saved.get("paidAhead").asInt()).isEqualTo(1);
        assertThat(school.get(OpeningSchool.CHANGES, OWNER_A)
                        .get("content")
                        .get(0)
                        .get("source")
                        .asString())
                .isEqualTo("EXCEL");

        JsonNode again = ok(upload(file, OWNER_A)).get("rows").get(0);
        assertThat(again.get("current").get("amount").asString()).isEqualTo("560.000");
        assertThat(again.get("version").asLong()).isZero();
        assertThat(ok(school.api.put(OpeningSchool.URI, Map.of("source", "EXCEL", "rows", rows), OWNER_A, ORG_A))
                        .get("unchanged")
                        .asInt())
                .isEqualTo(2);
    }

    // AC-28, AC-29: what must be looked at
    @Test
    void preview_linesToCheck() {
        ok(opening.save(OWNER_A, owed(opening.child2, "10.000")));

        JsonNode preview = ok(upload(
                file(
                        line("999", "Inconnu Un", 280, 280),
                        line("001", "Trabelsi Meriem", 280, 280),
                        line("002", "Ben Salah Yassine", 280, "28O", 280),
                        line("003", "Ben Salah Omar", 280),
                        line("003", "Ben Salah Omar", null, 280, null, null, null, "abc")),
                OWNER_A));

        List<JsonNode> rows = elements(preview.get("rows"));
        assertThat(rows.stream().map(OpeningBalanceFileIT::summary))
                .containsExactly(
                        "3 [UNKNOWN_STUDENT] OWED 840.000",
                        "4 [OTHER_NAME] OWED 840.000",
                        "5 [AMOUNT] null null",
                        "6 [STUDENT_TWICE] null null",
                        "7 [STUDENT_TWICE, AMOUNT] null null");
        assertThat(rows.get(0).get("student").isNull()).isTrue();
        assertThat(rows.get(2).get("months").get(0).get("unreadable").asString())
                .isEqualTo("28O");
        assertThat(rows.get(2).get("months").get(0).get("received").isNull()).isTrue();
        assertThat(rows.get(2).get("current").get("amount").asString()).isEqualTo("10.000");
        assertThat(rows.get(3).get("empty").asBoolean()).isTrue();
        assertThat(rows.get(3).get("monthly").asString()).isEqualTo("280.000");
        assertThat(elements(rows.get(4).get("unreadable")).stream()
                        .map(cell -> cell.get("column").asString() + " '"
                                + cell.get("text").asString() + "'"))
                .containsExactly("MONTHLY ''", "OTHER_OWED 'abc'");
    }

    // AC-31
    @Test
    void preview_wrongFiles_refused() {
        assertRefused(new byte[] {1, 2, 3, 4, 5}, "import.notXlsx");
        assertRefused(file(), "import.empty");
        assertRefused(Workbooks.of(List.of("Nom", "Montant"), List.of("x", 1)), "openingBalance.notTheFile");
        List<Object> february = new ArrayList<>(TITLES);
        february.add(8, "Reçu en janvier 2027");
        assertRefused(Workbooks.of(february, Arrays.asList("001", "x", null, 280)), "openingBalance.otherStart");
        List<List<Object>> many = new ArrayList<>(List.of(List.of("Aide"), TITLES));
        for (int i = 0; i < 3_001; i++) {
            many.add(List.of("M" + i, "x"));
        }
        assertRefused(Workbooks.of(many), "import.tooManyRows");
    }

    // AC-18, AC-19, AC-20
    @Test
    void file_otherRolesAndOrganizations_refused_andNothingInTheLogs(CapturedOutput output) {
        byte[] file = file(line("001", "Ben Salah Meriem", 281.234, 280));
        assertProblem(download("FR", null, ACCOUNTANT_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(upload(file, ACCOUNTANT_A1), HttpStatus.FORBIDDEN, "auth.forbidden");
        assertProblem(
                school.api.post(FILES, Map.of("language", "FR"), OWNER_B, ORG_B),
                HttpStatus.NOT_FOUND,
                "establishment.notFound");
        assertProblem(upload(file, OWNER_B, ORG_B), HttpStatus.NOT_FOUND, "establishment.notFound");

        ok(upload(file, OWNER_A));
        assertThat(output.getAll()).doesNotContain("281.234", "Meriem");
        assertThat(school.count("SELECT count(*) FROM opening_balance")).isZero();
    }

    // AC-5
    @Test
    void draftPlan_noFile() {
        opening = new OpeningSchool(fixture, mvc, clock).draft();
        school = opening.school;
        assertProblem(download("FR", null, OWNER_A), HttpStatus.CONFLICT, "feePlan.notActive");
        assertProblem(upload(file(), OWNER_A), HttpStatus.CONFLICT, "feePlan.notActive");
    }

    // ---------------------------------------------------------------------------------- helpers

    private static List<String> titles() {
        return TITLES.stream().map(Object::toString).toList();
    }

    private static byte[] file(List<Object>... lines) {
        List<List<Object>> rows = new ArrayList<>(List.of(List.of("Aide"), TITLES));
        rows.addAll(List.of(lines));
        return Workbooks.of(rows);
    }

    /** Price, the four months, other owed, paid ahead. */
    private static List<Object> line(String matricule, String name, @Nullable Object... amounts) {
        List<Object> line = new ArrayList<>(Arrays.asList(matricule, name, null));
        line.addAll(Arrays.asList(amounts));
        return line;
    }

    /** {@code 3 [OTHER_NAME] OWED 560.000}. */
    private static String summary(JsonNode row) {
        return row.get("line").asInt() + " "
                + elements(row.get("problems")).stream().map(JsonNode::asString).toList() + " "
                + (row.get("kind").isNull() ? null : row.get("kind").asString()) + " "
                + (row.get("amount").isNull() ? null : row.get("amount").asString());
    }

    private MvcTestResult download(String language, @Nullable UUID schoolClass, TestUser user) {
        return school.api.post(
                FILES,
                schoolClass == null
                        ? Map.of("language", language)
                        : Map.of("language", language, "schoolClassId", schoolClass),
                user,
                ORG_A);
    }

    private MvcTestResult upload(byte[] file, TestUser user) {
        return upload(file, user, ORG_A);
    }

    private MvcTestResult upload(byte[] file, TestUser user, UUID tenant) {
        return mvc.post()
                .uri(PREVIEWS)
                .multipart()
                .file(new MockMultipartFile("file", "C:\\Users\\x\\soldes.xlsx", "application/octet-stream", file))
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant))
                .exchange();
    }

    private void assertRefused(byte[] file, String code) {
        MvcTestResult result = upload(file, OWNER_A);
        assertProblem(result, HttpStatus.BAD_REQUEST, "request.invalid");
        JsonNode error = Json.body(result).get("errors").get(0);
        assertThat(error.get("field").asString()).isEqualTo("file");
        assertThat(error.get("code").asString()).isEqualTo(code);
    }
}
