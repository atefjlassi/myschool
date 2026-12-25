package com.myschool.finance.internal.web;

import static com.myschool.testsupport.PaymentSchool.account;
import static com.myschool.testsupport.PaymentSchool.accounts;
import static com.myschool.testsupport.PaymentSchool.cash;
import static com.myschool.testsupport.PaymentSchool.elements;
import static com.myschool.testsupport.PaymentSchool.ok;
import static com.myschool.testsupport.PaymentSchool.payments;
import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.student.PersonNames;
import com.myschool.testsupport.Json;
import com.myschool.testsupport.PaymentSchool;
import com.myschool.testsupport.SettableClock;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-105 AC-1, AC-2, AC-57, AC-58, ADR-0014 1b (h): what each school and each organization sees of a family. */
@TenantIsolationTest
@Import(SettableClock.Configuration.class)
@RequiredArgsConstructor
class PaymentScopeIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final SettableClock clock;

    private PaymentSchool school;
    /** A brother who was never in A1. */
    private UUID hidden;

    @BeforeEach
    void setUp() {
        school = new PaymentSchool(fixture, mvc, clock).open();
        hidden = school.child(
                school.family, ESTABLISHMENT_A2, "HID-77", new PersonNames("Ben Salah", "Invisible", "بن صالح", "خفي"));
    }

    // AC-2: the family left for another school: what is due here is found and paid, with names and amounts only
    @Test
    void formerSchool_findsAndRecords_namesAndAmountsOnly() {
        leave();
        // F-102 hides the family and the students
        assertProblem(
                school.api.get(StudentCalls.family(school.family), SECRETARY_A1, ORG_A),
                HttpStatus.NOT_FOUND,
                "family.notFound");

        for (String q : List.of("meriem", "00132", "testeur", "ياسين", "ben sal")) {
            JsonNode page = school.get(accounts(ESTABLISHMENT_A1) + "?q=" + q, SECRETARY_A1);
            assertThat(page.get("page").get("totalElements").asInt()).as(q).isEqualTo(1);
            JsonNode item = page.get("content").get(0);
            assertThat(item.get("former").asBoolean()).isTrue();
            assertThat(item.get("left").asString()).isEqualTo("6430.000");
            assertThat(item.get("family").get("visible").asBoolean()).isFalse();
            assertHidesTheRest(page);
        }
        JsonNode account = school.account(SECRETARY_A1);
        assertThat(account.get("former").asBoolean()).isTrue();
        assertThat(elements(account.get("family").get("students")).stream()
                        .map(student -> student.get("matricule").asString() + student.get("visible")))
                .containsExactly("00131false", "00132false");
        assertThat(account.get("guardians").get(0).get("firstNameFr").asString())
                .isEqualTo("Parent");
        assertHidesTheRest(account);

        JsonNode payment = ok(school.record(school.request(List.of(cash("6430.000"))), SECRETARY_A1));
        assertHidesTheRest(payment);
        assertThat(payment.get("means")
                        .get(0)
                        .get("lines")
                        .get(0)
                        .get("student")
                        .get("visible")
                        .asBoolean())
                .isFalse();
        assertHidesTheRest(school.get(payments(ESTABLISHMENT_A1) + "?q=meriem", SECRETARY_A1));
        // the OWNER can open the family
        assertThat(school.account(OWNER_A).get("family").get("visible").asBoolean())
                .isTrue();

        // nothing due any more: found only through the past payment
        assertThat(school.get(accounts(ESTABLISHMENT_A1) + "?q=meriem", SECRETARY_A1)
                        .get("content"))
                .isEmpty();
        assertThat(school.account(SECRETARY_A1).get("balance").get("left").asString())
                .isEqualTo("0.000");
        assertThat(school.get(payments(ESTABLISHMENT_A1) + "?q=meriem", SECRETARY_A1)
                        .get("content"))
                .hasSize(1);
    }

    // AC-2: here, gone with something due, gone with a credit; not gone with nothing; page by page
    @Test
    void search_currentAndFormerFamilies_pageByPage() {
        UUID owing = familyWith("00201", "Meriema", true);
        UUID credit = familyWith("00202", "Meriemb", false);
        school.paid(credit, List.of(cash("50.000")));
        UUID nothing = familyWith("00203", "Meriemc", false);
        for (UUID family : List.of(owing, credit, nothing)) {
            school.update("UPDATE student SET establishment_id = ? WHERE family_id = ?", ESTABLISHMENT_A2, family);
        }

        // by the name of a child: the family with a credit was never charged for this one, so it is not named
        assertThat(found("meriem", 0, 20)).containsExactlyInAnyOrder(school.family, owing);
        assertThat(found("00202", 0, 20)).isEmpty();
        assertThat(found("00203", 0, 20)).isEmpty();
        // by the name of the guardian
        List<UUID> all = found("testeur", 0, 20);
        assertThat(all).containsExactlyInAnyOrder(school.family, owing, credit);
        for (int page = 0; page < 3; page++) {
            assertThat(found("testeur", page, 1)).containsExactly(all.get(page));
        }
        assertThat(found("testeur", 3, 1)).isEmpty();
        assertThat(school.get(accounts(ESTABLISHMENT_A1) + "?q=testeur&page=0&size=1", SECRETARY_A1)
                        .get("page")
                        .get("totalElements")
                        .asInt())
                .isEqualTo(3);
    }

    private UUID familyWith(String matricule, String name, boolean charged) {
        UUID family = school.family();
        UUID child = school.child(family, matricule, name, "مريم");
        if (charged) {
            school.enroll(child, school.year, school.level);
        }
        return family;
    }

    private List<UUID> found(String q, int page, int size) {
        return elements(school.get(
                                accounts(ESTABLISHMENT_A1) + "?q=" + q + "&page=" + page + "&size=" + size,
                                SECRETARY_A1)
                        .get("content"))
                .stream()
                .map(item -> UUID.fromString(item.get("family").get("id").asString()))
                .toList();
    }

    // ADR-0014 1b (h): a search never tells that another child exists
    @Test
    void search_hiddenBrother_findsNothing() {
        ok(school.record(school.request(List.of(cash("10.000"))), SECRETARY_A1));
        for (String q : List.of("invisible", "HID-77", "خفي")) {
            assertThat(school.get(accounts(ESTABLISHMENT_A1) + "?q=" + q, SECRETARY_A1)
                            .get("content"))
                    .as(q)
                    .isEmpty();
            assertThat(school.get(payments(ESTABLISHMENT_A1) + "?q=" + q, SECRETARY_A1)
                            .get("content"))
                    .as(q)
                    .isEmpty();
        }
        // the family is visible here, the brother is still not mentioned
        JsonNode account = school.account(SECRETARY_A1);
        assertThat(account.get("family").get("visible").asBoolean()).isTrue();
        assertThat(account.get("former").asBoolean()).isFalse();
        assertHidesTheRest(account);
    }

    // AC-1, AC-24: each school has its own money
    @Test
    void otherSchoolOfTheFamily_separateMoney() {
        JsonNode payment = ok(school.record(school.request(List.of(cash("7000.000"))), OWNER_A));

        JsonNode there = school.get(account(ESTABLISHMENT_A2, school.family), OWNER_A);
        assertThat(there.get("balance").toString())
                .isEqualTo("{\"paid\":\"0.000\",\"covered\":\"0.000\",\"left\":\"0.000\",\"credit\":\"0.000\","
                        + "\"refundableCredit\":\"0.000\"}");
        assertThat(elements(there.get("family").get("students")).stream()
                        .map(student -> student.get("matricule").asString()))
                .containsExactly("HID-77");
        assertThat(school.get(payments(ESTABLISHMENT_A2), OWNER_A).get("content"))
                .isEmpty();
        assertProblem(
                school.api.get(
                        payments(ESTABLISHMENT_A2) + "/" + payment.get("id").asString(), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "payment.notFound");
        assertProblem(
                school.api.get(account(ESTABLISHMENT_A2, school.family), SECRETARY_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
        // a family that has nothing here
        UUID elsewhere = school.family();
        school.child(elsewhere, ESTABLISHMENT_A2, "00900", new PersonNames("Ben Ali", "Nour", null, null));
        assertProblem(
                school.api.get(account(ESTABLISHMENT_A1, elsewhere), OWNER_A, ORG_A),
                HttpStatus.NOT_FOUND,
                "family.notFound");
        assertProblem(
                school.record(school.request(elsewhere, List.of(cash("1.000")), List.of()), OWNER_A),
                HttpStatus.NOT_FOUND,
                "family.notFound");
    }

    // AC-58: another organization reads, pays or changes nothing by id, filter or number
    @Test
    void otherOrganization_everyOperation_nothing() {
        JsonNode payment = ok(school.record(school.request(List.of(cash("10.000"))), OWNER_A));
        String paymentId = payment.get("id").asString();
        long rows = school.count("SELECT count(*) FROM payment_allocation");
        Map<String, Object> request = school.request(List.of(cash("1.000")));
        List<Map<String, Object>> sharing = List.of(PaymentSchool.line(
                school.installment(school.child1, "TUITION", "2026-10").toString(), "1.000", "280.000"));

        assertProblem(asB(account(ESTABLISHMENT_B1, school.family)), HttpStatus.NOT_FOUND, "family.notFound");
        assertProblem(asB(payments(ESTABLISHMENT_B1) + "/" + paymentId), HttpStatus.NOT_FOUND, "payment.notFound");
        assertProblem(
                asB(payments(ESTABLISHMENT_A1) + "/" + paymentId), HttpStatus.NOT_FOUND, "establishment.notFound");
        assertProblem(asB(payments(ESTABLISHMENT_A1)), HttpStatus.NOT_FOUND, "establishment.notFound");
        for (String query :
                List.of("?q=meriem", "?q=00001", "?family=" + school.family, "?person=" + OWNER_A.id(), "")) {
            assertThat(Json.body(asB(payments(ESTABLISHMENT_B1) + query)).get("content"))
                    .as(query)
                    .isEmpty();
        }
        assertThat(Json.body(asB(accounts(ESTABLISHMENT_B1) + "?q=meriem")).get("content"))
                .isEmpty();
        assertProblem(
                post(
                        account(ESTABLISHMENT_B1, school.family) + "/sharing-proposals",
                        Map.of("means", List.of(Map.of("method", "CASH", "amount", "1.000")))),
                HttpStatus.NOT_FOUND,
                "family.notFound");
        assertProblem(
                post(
                        account(ESTABLISHMENT_B1, school.family) + "/credit-uses",
                        Map.of("idempotencyKey", UUID.randomUUID(), "sharing", sharing)),
                HttpStatus.NOT_FOUND,
                "family.notFound");
        assertProblem(post(payments(ESTABLISHMENT_B1), request), HttpStatus.NOT_FOUND, "family.notFound");
        // a family of B that tries to pay an installment of A
        UUID familyB = familyOfB();
        request.put("familyId", familyB);
        request.put("payerGuardianId", school.primaryGuardian(familyB));
        request.put("sharing", sharing);
        assertProblem(post(payments(ESTABLISHMENT_B1), request), HttpStatus.CONFLICT, "resource.conflict");

        assertThat(school.count("SELECT count(*) FROM payment")).isEqualTo(1);
        assertThat(school.count("SELECT count(*) FROM payment_allocation")).isEqualTo(rows);
    }

    // ---------------------------------------------------------------------------------- helpers

    /** Both children go to A2; their fees of A1 stay due there. */
    private void leave() {
        school.update(
                "UPDATE student SET establishment_id = ? WHERE id IN (?, ?)",
                ESTABLISHMENT_A2,
                school.child1,
                school.child2);
    }

    /** No phone, no other child, no address. */
    private void assertHidesTheRest(JsonNode answer) {
        assertThat(answer.toString())
                .doesNotContain(
                        "Invisible", "HID-77", "خفي", hidden.toString(), "+216", "phone", "address", "birthDate");
    }

    private UUID familyOfB() {
        var students = new com.myschool.testsupport.StudentTestData(fixture);
        UUID family = students.family(ORG_B);
        students.student(ORG_B, family, ESTABLISHMENT_B1, "B-1");
        return family;
    }

    private MvcTestResult asB(String uri) {
        return school.api.get(uri, OWNER_B, ORG_B);
    }

    private MvcTestResult post(String uri, Object body) {
        return school.api.post(uri, body, OWNER_B, ORG_B);
    }
}
