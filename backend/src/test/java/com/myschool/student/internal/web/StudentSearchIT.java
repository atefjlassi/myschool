package com.myschool.student.internal.web;

import static com.myschool.testsupport.StudentCalls.FAMILIES;
import static com.myschool.testsupport.StudentCalls.STUDENTS;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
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
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import tools.jackson.databind.JsonNode;

/** F-102 AC-17..AC-20, AC-36, design 4.5, 8: student and family lists. */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentSearchIT {

    private static final LocalDate BIRTH = LocalDate.of(2016, 3, 14);

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private StudentTestData data;
    private UUID familyBenSalah;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        data = new StudentTestData(fixture);
        familyBenSalah = data.family(ORG_A);
        data.student(
                ORG_A,
                familyBenSalah,
                ESTABLISHMENT_A1,
                "00001",
                "ACTIVE",
                new PersonNames("Ben Salah", "Yassine", "بن صالح", "ياسين"),
                BIRTH);
        data.student(
                ORG_A,
                familyBenSalah,
                ESTABLISHMENT_A2,
                "00002",
                "ACTIVE",
                new PersonNames("Ben Salah", "Amira", "بن صالح", "أميرة"),
                BIRTH);
        UUID other = data.family(ORG_A);
        data.student(
                ORG_A,
                other,
                ESTABLISHMENT_A1,
                "OL-100",
                "ARCHIVED",
                new PersonNames("Trabelsi", "Rania", null, null),
                BIRTH);
        data.student(
                ORG_A,
                other,
                ESTABLISHMENT_A1,
                "00004",
                "ACTIVE",
                new PersonNames(null, null, "العامري", "سلمى"),
                BIRTH);
        data.student(ORG_A, other, ESTABLISHMENT_A1, "Z-9", "ACTIVE", new PersonNames("Zed", "Zoe", null, null), BIRTH);
    }

    private JsonNode list(String query, TestUser user, UUID tenant) {
        return calls.get(STUDENTS + query, user, tenant);
    }

    private static List<String> matricules(JsonNode page) {
        List<String> values = new ArrayList<>();
        page.get("content").forEach(item -> values.add(item.get("matricule").asString()));
        return values;
    }

    /** {@code q} passed as a URI variable (strictly encoded: spaces, Arabic, %, _ and + arrive as typed). */
    private JsonNode search(String q, String extraQuery, TestUser user) {
        return Json.body(mvc.get()
                .uri(STUDENTS + "?q={q}" + extraQuery, q)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, ORG_A))
                .exchange());
    }

    private JsonNode families(String q, TestUser user) {
        return Json.body(mvc.get()
                .uri(FAMILIES + "?q={q}", q)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, ORG_A))
                .exchange());
    }

    // AC-17: scoped users see E1 only; OWNER sees both; default page size 25; active only by default
    @Test
    void list_scope() {
        assertThat(matricules(list("", SECRETARY_A1, ORG_A))).containsExactlyInAnyOrder("00001", "00004", "Z-9");
        assertThat(matricules(list("", ACCOUNTANT_A1, ORG_A))).hasSize(3);
        JsonNode owner = list("", OWNER_A, ORG_A);
        assertThat(matricules(owner)).containsExactlyInAnyOrder("00001", "00002", "00004", "Z-9");
        assertThat(owner.get("page").get("size").asInt()).isEqualTo(25);
        assertThat(owner.get("page").get("totalElements").asLong()).isEqualTo(4);
        // AC-29: tenant B sees nothing of A
        assertThat(matricules(list("", OWNER_B, ORG_B))).isEmpty();
    }

    // design 2: establishment filter = scope ∩ {establishment}; out of scope -> empty page
    @Test
    void list_establishmentFilter() {
        assertThat(matricules(list("?establishment=" + ESTABLISHMENT_A2, OWNER_A, ORG_A)))
                .containsExactly("00002");
        assertThat(matricules(list("?establishment=" + ESTABLISHMENT_A2, DIRECTOR_A1, ORG_A)))
                .isEmpty();
    }

    // AC-19, AC-22: status filter
    @Test
    void list_statusFilter() {
        assertThat(matricules(list("?status=ARCHIVED", OWNER_A, ORG_A))).containsExactly("OL-100");
        assertThat(matricules(list("?status=ALL", OWNER_A, ORG_A))).hasSize(5);
    }

    // AC-18: FR and AR word prefixes (normalized), every token
    @Test
    void search_names() {
        assertThat(matricules(search("ben sal", "", OWNER_A))).containsExactlyInAnyOrder("00001", "00002");
        assertThat(matricules(search("BENSAL", "", OWNER_A))).isEmpty();
        assertThat(matricules(search("yass ben", "", OWNER_A))).containsExactly("00001");
        assertThat(matricules(search("امير", "", OWNER_A))).containsExactly("00002");
        assertThat(matricules(search("salma", "", OWNER_A))).isEmpty();
        assertThat(matricules(search("العام", "", OWNER_A))).containsExactly("00004");
        // not a word prefix
        assertThat(matricules(search("alah", "", OWNER_A))).isEmpty();
    }

    // AC-18: matricule prefix, case-insensitive; % and _ are literal
    @Test
    void search_matriculeAndEscaping() {
        assertThat(matricules(search("ol-1", "&status=ALL", OWNER_A))).containsExactly("OL-100");
        assertThat(matricules(search("z-9", "", OWNER_A))).containsExactly("Z-9");
        // LIKE wildcards in the input are literal (unescaped, "%%" or "__" would match every row)
        assertThat(matricules(search("%%", "", OWNER_A))).isEmpty();
        assertThat(matricules(search("__", "", OWNER_A))).isEmpty();
        assertThat(matricules(search("0_0", "", OWNER_A))).isEmpty();
    }

    // AC-18: guardian phone, at least 4 digits anywhere, spaces ignored
    @Test
    void search_guardianPhone() {
        String phone = data.guardianPhone(familyBenSalah); // +21629nnnnnn
        String local = phone.substring(4); // the 8 local digits, typed with a space
        String spaced = local.substring(0, 2) + " " + local.substring(2);

        assertThat(matricules(search(spaced, "", OWNER_A))).containsExactlyInAnyOrder("00001", "00002");
        assertThat(matricules(search(spaced, "", SECRETARY_A1))).containsExactly("00001");
    }

    // AC-17: sort by last name per language, falling back to the other script; by matricule desc
    @Test
    void sort_perLanguageWithFallback() {
        assertThat(matricules(list("?sort=lastNameFr,asc", OWNER_A, ORG_A)))
                .containsExactly("00002", "00001", "Z-9", "00004");
        assertThat(matricules(list("?sort=lastNameAr,asc", OWNER_A, ORG_A)))
                .containsExactly("Z-9", "00004", "00002", "00001");
        assertThat(matricules(list("?sort=matricule,desc", OWNER_A, ORG_A)))
                .containsExactly("Z-9", "00004", "00002", "00001");
        assertThat(calls.api()
                        .get(STUDENTS + "?sort=birthDate,asc", OWNER_A, ORG_A)
                        .getResponse()
                        .getStatus())
                .isEqualTo(400);
    }

    // AC-19: list item content (primary guardian phone, documentGaps, establishment)
    @Test
    void list_itemContent() {
        JsonNode item = search("العام", "", OWNER_A).get("content").get(0);

        assertThat(item.get("primaryGuardianPhone").asString()).startsWith("+21629");
        assertThat(item.get("documentGaps")).extracting(JsonNode::asString).containsExactly("NAME_FR", "GENDER");
        assertThat(item.get("establishment").get("nameFr").asString()).isEqualTo("Alpha Primaire");
    }

    // AC-36: planUsage for the OWNER only, exceeded when active > plan
    @Test
    void list_planUsage_ownerOnly() {
        JsonNode usage = list("", OWNER_A, ORG_A).get("planUsage");
        assertThat(usage.get("activeStudents").asInt()).isEqualTo(4);
        assertThat(usage.get("maxStudents").asInt()).isEqualTo(300);
        assertThat(usage.get("exceeded").asBoolean()).isFalse();
        JsonNode director = list("", DIRECTOR_A1, ORG_A);
        assertThat(director.has("planUsage") && !director.get("planUsage").isNull())
                .isFalse();

        fixture.asOwner(() -> fixture.owner()
                .sql("UPDATE organization SET plan_max_students = 3 WHERE id = ?")
                .param(ORG_A)
                .update());
        assertThat(list("", OWNER_A, ORG_A).get("planUsage").get("exceeded").asBoolean())
                .isTrue();
    }

    // AC-20: families visible to the caller, searched by guardian name or phone, with counts
    @Test
    void families_scopeSearchAndCounts() {
        UUID onlyE2 = data.family(ORG_A);
        data.student(ORG_A, onlyE2, ESTABLISHMENT_A2, "00009");
        UUID empty = data.family(ORG_A);

        JsonNode owner = calls.get(FAMILIES, OWNER_A, ORG_A);
        assertThat(owner.get("page").get("totalElements").asLong()).isEqualTo(4);
        JsonNode secretary = calls.get(FAMILIES, SECRETARY_A1, ORG_A);
        List<String> ids = new ArrayList<>();
        secretary.get("content").forEach(item -> ids.add(item.get("id").asString()));
        assertThat(ids).hasSize(2).doesNotContain(onlyE2.toString(), empty.toString());

        String phone = data.guardianPhone(familyBenSalah);
        JsonNode byPhone = families(phone.substring(4, 6) + " " + phone.substring(6), OWNER_A);
        assertThat(byPhone.get("content")).hasSize(1);
        JsonNode item = byPhone.get("content").get(0);
        assertThat(item.get("studentCount").asInt()).isEqualTo(2);
        assertThat(item.get("activeStudentCount").asInt()).isEqualTo(2);
        assertThat(item.get("primaryGuardian").get("phone").asString()).isEqualTo(phone);
        assertThat(families("testeur par", OWNER_A).get("content")).hasSize(4);
        assertThat(families("nobody", OWNER_A).get("content")).isEmpty();
        assertThat(calls.get(FAMILIES, OWNER_B, ORG_B).get("content")).isEmpty();
    }
}
