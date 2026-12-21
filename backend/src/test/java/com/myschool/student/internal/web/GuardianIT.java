package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StudentCalls.errors;
import static com.myschool.testsupport.StudentCalls.family;
import static com.myschool.testsupport.StudentCalls.guardian;
import static com.myschool.testsupport.StudentCalls.guardians;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-102 AC-13..AC-16, rule 11, design 6.8: guardians and family edits. */
@TenantIsolationTest
@RequiredArgsConstructor
class GuardianIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private StudentTestData data;
    private UUID familyId;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        data = new StudentTestData(fixture);
        familyId = data.family(ORG_A);
        data.student(ORG_A, familyId, ESTABLISHMENT_A1, "00001");
    }

    private static Map<String, Object> newGuardian(String phone) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("lastNameFr", "Testeur");
        body.put("firstNameFr", "Oncle");
        body.put("relationship", "OTHER");
        body.put("phone", phone);
        return body;
    }

    private MvcTestResult add(String phone) {
        return calls.api().post(guardians(familyId), newGuardian(phone), SECRETARY_A1, ORG_A);
    }

    private long familyVersion() {
        return calls.get(family(familyId), OWNER_A, ORG_A).get("version").asLong();
    }

    // AC-13: up to 4 guardians, the 5th -> 409 family.guardianLimit; new guardians never primary; version bumped
    @Test
    void addGuardian_limitFour() {
        long before = familyVersion();
        MvcTestResult first = add(null);
        assertThat(first).hasStatus(HttpStatus.CREATED);
        assertThat(Json.body(first).get("primary").asBoolean()).isFalse();
        assertThat(familyVersion()).isGreaterThan(before);
        assertThat(add(StudentTestData.nextPhone())).hasStatus(HttpStatus.CREATED);
        assertThat(add(null)).hasStatus(HttpStatus.CREATED);

        assertProblem(add(null), HttpStatus.CONFLICT, "family.guardianLimit");
    }

    // AC-16: phone used by another guardian of the organization -> 409 on add and on update
    @Test
    void phoneInUse_addAndUpdate_409() {
        UUID other = data.family(ORG_A);
        String used = data.guardianPhone(other);

        MvcTestResult added = add(used);
        assertProblem(added, HttpStatus.CONFLICT, "guardian.phoneInUse");
        assertThat(errors(added)).containsExactly("phone:guardian.phoneInUse");

        UUID primary = data.primaryGuardian(familyId);
        MvcTestResult updated = calls.api()
                .patch(guardian(familyId, primary), Map.of("version", 0, "phone", used), SECRETARY_A1, ORG_A);
        assertProblem(updated, HttpStatus.CONFLICT, "guardian.phoneInUse");
    }

    // AC-14: set primary swaps in one transaction; the new primary needs a phone
    @Test
    void setPrimary_swaps_andRequiresPhone() {
        UUID oldPrimary = data.primaryGuardian(familyId);
        UUID withPhone = UUID.fromString(
                Json.body(add(StudentTestData.nextPhone())).get("id").asString());
        UUID withoutPhone = UUID.fromString(Json.body(add(null)).get("id").asString());

        MvcTestResult noPhone = calls.api()
                .put(
                        family(familyId) + "/primary-guardian",
                        Map.of("version", familyVersion(), "guardianId", withoutPhone),
                        SECRETARY_A1,
                        ORG_A);
        assertProblem(noPhone, HttpStatus.BAD_REQUEST, "request.invalid");
        assertThat(errors(noPhone)).containsExactly("guardianId:guardian.phoneRequiredForPrimary");

        MvcTestResult swapped = calls.api()
                .put(
                        family(familyId) + "/primary-guardian",
                        Map.of("version", familyVersion(), "guardianId", withPhone),
                        SECRETARY_A1,
                        ORG_A);
        assertThat(swapped).hasStatus(HttpStatus.OK);
        JsonNode list = Json.body(swapped).get("guardians");
        assertThat(list.get(0).get("id").asString()).isEqualTo(withPhone.toString());
        assertThat(list.get(0).get("primary").asBoolean()).isTrue();
        assertThat(list)
                .filteredOn(g -> g.get("id").asString().equals(oldPrimary.toString()))
                .singleElement()
                .satisfies(g -> assertThat(g.get("primary").asBoolean()).isFalse());
        // stale family version -> 409 resource.conflict
        assertProblem(
                calls.api()
                        .put(
                                family(familyId) + "/primary-guardian",
                                Map.of("version", 0, "guardianId", oldPrimary),
                                SECRETARY_A1,
                                ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
    }

    // AC-15: the primary (or only) guardian cannot be removed; another one is deleted
    @Test
    void removeGuardian_primary409_otherDeleted() {
        UUID primary = data.primaryGuardian(familyId);
        assertProblem(
                calls.api().delete(guardian(familyId, primary) + "?version=0", SECRETARY_A1, ORG_A),
                HttpStatus.CONFLICT,
                "guardian.cannotRemovePrimary");
        JsonNode added = Json.body(add(null));

        MvcTestResult removed = calls.api()
                .delete(
                        guardian(familyId, UUID.fromString(added.get("id").asString())) + "?version="
                                + added.get("version").asLong(),
                        SECRETARY_A1,
                        ORG_A);

        assertThat(removed).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(calls.get(family(familyId), OWNER_A, ORG_A).get("guardians")).hasSize(1);
    }

    // AC-21: guardian PATCH merges; clearing the primary's phone -> 400; stale version -> 409
    @Test
    void updateGuardian_mergeAndRules() {
        UUID primary = data.primaryGuardian(familyId);
        MvcTestResult renamed = calls.api()
                .patch(
                        guardian(familyId, primary),
                        Map.of("version", 0, "lastNameAr", "المختبر", "firstNameAr", "أم"),
                        SECRETARY_A1,
                        ORG_A);
        assertThat(renamed).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(renamed);
        assertThat(body.get("lastNameFr").asString()).isEqualTo("Testeur");
        assertThat(body.get("lastNameAr").asString()).isEqualTo("المختبر");

        Map<String, Object> clear = new LinkedHashMap<>();
        clear.put("version", body.get("version").asLong());
        clear.put("phone", null);
        MvcTestResult cleared = calls.api().patch(guardian(familyId, primary), clear, SECRETARY_A1, ORG_A);
        assertThat(errors(cleared)).containsExactly("phone:guardian.phoneRequiredForPrimary");

        assertProblem(
                calls.api().patch(guardian(familyId, primary), Map.of("version", 0), SECRETARY_A1, ORG_A),
                HttpStatus.CONFLICT,
                "resource.conflict");
        // a guardian id of another family -> 404 guardian.notFound
        UUID other = data.primaryGuardian(data.family(ORG_A));
        assertProblem(
                calls.api().patch(guardian(familyId, other), Map.of("version", 0), SECRETARY_A1, ORG_A),
                HttpStatus.NOT_FOUND,
                "guardian.notFound");
    }

    // address: trimmed, > 300 -> family.addressTooLong; ACCOUNTANT -> 403
    @Test
    void updateFamily_address() {
        MvcTestResult updated = calls.api()
                .patch(
                        family(familyId),
                        Map.of("version", familyVersion(), "addressText", "  12 rue des Oliviers  "),
                        SECRETARY_A1,
                        ORG_A);
        assertThat(updated).hasStatus(HttpStatus.OK);
        assertThat(Json.body(updated).get("addressText").asString()).isEqualTo("12 rue des Oliviers");

        assertThat(errors(calls.api()
                        .patch(
                                family(familyId),
                                Map.of("version", familyVersion(), "addressText", "x".repeat(299) + " yy"),
                                SECRETARY_A1,
                                ORG_A)))
                .containsAnyOf("addressText:family.addressTooLong", "addressText:validation.tooLong");
        assertProblem(
                calls.api().patch(family(familyId), Map.of("version", familyVersion()), ACCOUNTANT_A1, ORG_A),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // design 6.8: concurrent adds of a 4th and a 5th guardian -> exactly one 409 (family row lock)
    @Test
    void addGuardian_concurrentFourthAndFifth_oneRefused() throws Exception {
        add(null);
        add(null);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Callable<Integer>> tasks = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                tasks.add(() -> add(null).getResponse().getStatus());
            }
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> future : pool.invokeAll(tasks)) {
                statuses.add(future.get());
            }
            assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdownNow();
        }
        assertThat(calls.get(family(familyId), OWNER_A, ORG_A).get("guardians")).hasSize(4);
    }
}
