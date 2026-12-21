package com.myschool.student.internal.web;

import static com.myschool.testsupport.StudentCalls.FAMILIES;
import static com.myschool.testsupport.StudentCalls.LOOKUPS;
import static com.myschool.testsupport.StudentCalls.STUDENTS;
import static com.myschool.testsupport.StudentCalls.family;
import static com.myschool.testsupport.StudentCalls.student;
import static com.myschool.testsupport.TenantFixture.ACCOUNTANT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.StudentCalls;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** F-102 AC-32, design 7.2: one {@code viewed} per detail; 404, lists, searches, lookups, history: none. */
@TenantIsolationTest
@RequiredArgsConstructor
class StudentViewAuditIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private UUID familyId;
    private UUID studentE1;
    private UUID studentE2;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        StudentTestData data = new StudentTestData(fixture);
        familyId = data.family(ORG_A);
        studentE1 = data.student(ORG_A, familyId, ESTABLISHMENT_A1, "00001");
        UUID otherFamily = data.family(ORG_A);
        studentE2 = data.student(ORG_A, otherFamily, ESTABLISHMENT_A2, "00002");
    }

    @Test
    void detail_writesOneViewedPerCall() {
        assertThat(calls.api().get(student(studentE1), ACCOUNTANT_A1, ORG_A)).hasStatus(HttpStatus.OK);
        assertThat(calls.api().get(student(studentE1), ACCOUNTANT_A1, ORG_A)).hasStatus(HttpStatus.OK);
        assertThat(calls.api().get(family(familyId), SECRETARY_A1, ORG_A)).hasStatus(HttpStatus.OK);

        assertThat(fixture.auditRows("student.viewed")).hasSize(2).allSatisfy(row -> {
            assertThat(row.get("target_id")).isEqualTo(studentE1);
            assertThat(row.get("actor_user_id")).isEqualTo(ACCOUNTANT_A1.id());
            assertThat(row.get("outcome")).isEqualTo("ok");
        });
        assertThat(fixture.auditRows("family.viewed")).singleElement().satisfies(row -> {
            assertThat(row.get("target_id")).isEqualTo(familyId);
            assertThat(row.get("context_id")).isEqualTo(familyId);
        });
    }

    @Test
    void notFoundListsSearchesLookupsHistory_writeNothing() {
        assertThat(calls.api().get(student(studentE2), SECRETARY_A1, ORG_A)).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(calls.api().get(student(UUID.randomUUID()), OWNER_A, ORG_A)).hasStatus(HttpStatus.NOT_FOUND);
        calls.api().get(STUDENTS + "?q=test", OWNER_A, ORG_A);
        calls.api().get(FAMILIES + "?q=test", OWNER_A, ORG_A);
        calls.api().post(LOOKUPS, Map.of("phone", "20 999 999"), OWNER_A, ORG_A);
        calls.api().get(student(studentE1) + "/history-events", OWNER_A, ORG_A);
        calls.api().get(family(familyId) + "/history-events", OWNER_A, ORG_A);

        assertThat(fixture.auditRows()).isEmpty();
    }
}
