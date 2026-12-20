package com.myschool.student.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.StudentCalls.LOOKUPS;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.SECRETARY_A1;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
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
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-102 AC-8, AC-29, design 6.4, Gate 2 Q6: phone lookup. */
@TenantIsolationTest
@RequiredArgsConstructor
class FamilyLookupIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private StudentCalls calls;
    private StudentTestData data;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        calls = new StudentCalls(mvc, fixture);
        data = new StudentTestData(fixture);
    }

    private MvcTestResult lookup(String phone, TenantFixture.TestUser user, UUID tenant) {
        return calls.api().post(LOOKUPS, Map.of("phone", phone), user, tenant);
    }

    // AC-8: a known phone typed in another form -> the family, visible, with phones and children
    @Test
    void lookup_knownPhoneVisibleFamily_fullGuardians() {
        UUID familyId = data.family(ORG_A);
        data.student(ORG_A, familyId, ESTABLISHMENT_A1, "00001");
        String phone = data.guardianPhone(familyId); // +21629xxxxxx

        MvcTestResult result = lookup(phone.substring(4, 6) + " " + phone.substring(6), SECRETARY_A1, ORG_A);

        assertThat(result).hasStatus(HttpStatus.OK);
        JsonNode body = Json.body(result);
        assertThat(body.get("found").asBoolean()).isTrue();
        JsonNode family = body.get("family");
        assertThat(family.get("id").asString()).isEqualTo(familyId.toString());
        assertThat(family.get("visible").asBoolean()).isTrue();
        assertThat(family.get("guardians").get(0).get("phone").asString()).isEqualTo(phone);
        assertThat(family.get("children").get(0).get("inScope").asBoolean()).isTrue();
        assertThat(family.get("children").get(0).get("matricule").asString()).isEqualTo("00001");
    }

    // Gate 2 Q6: family only in another establishment -> visible=false, no phones/emails, children projected
    @Test
    void lookup_familyOutOfScope_noPhonesChildrenProjected() {
        UUID familyId = data.family(ORG_A);
        data.guardian(ORG_A, familyId, StudentTestData.nextPhone());
        data.student(ORG_A, familyId, ESTABLISHMENT_A2, "00002");

        JsonNode family = Json.body(lookup(data.guardianPhone(familyId), SECRETARY_A1, ORG_A))
                .get("family");

        assertThat(family.get("visible").asBoolean()).isFalse();
        assertThat(family.get("guardians")).hasSize(2);
        family.get("guardians").forEach(guardian -> {
            assertThat(guardian.get("phone").isNull()).isTrue();
            assertThat(guardian.get("email").isNull()).isTrue();
            assertThat(guardian.get("lastNameFr").asString()).isEqualTo("Testeur");
        });
        JsonNode child = family.get("children").get(0);
        assertThat(child.get("inScope").asBoolean()).isFalse();
        assertThat(child.get("id").isNull()).isTrue();
        assertThat(child.get("matricule").isNull()).isTrue();
        assertThat(child.get("establishment").get("id").asString()).isEqualTo(ESTABLISHMENT_A2.toString());
    }

    // unknown phone -> found=false; invalid -> 400 phone.invalid
    @Test
    void lookup_unknownOrInvalid() {
        assertThat(Json.body(lookup("20 999 999", OWNER_A, ORG_A)).get("found").asBoolean())
                .isFalse();
        assertProblem(lookup("1234567", OWNER_A, ORG_A), HttpStatus.BAD_REQUEST, "phone.invalid");
    }

    // AC-29: another tenant's phone -> found=false
    @Test
    void lookup_otherTenantsPhone_notFound() {
        UUID familyId = data.family(ORG_A);
        data.student(ORG_A, familyId, ESTABLISHMENT_A1, "00003");

        JsonNode body = Json.body(lookup(data.guardianPhone(familyId), OWNER_B, ORG_B));

        assertThat(body.get("found").asBoolean()).isFalse();
        assertThat(body.has("family") && !body.get("family").isNull()).isFalse();
    }

    // AC-32: no audit row; design 6.4: the 61st call in a minute -> 429 request.rateLimited
    @Test
    void lookup_noAudit_and_rateLimitedAfter60() {
        // fixed one-minute windows: if a window boundary falls inside the loop, the limit hits later (<= 120)
        MvcTestResult limited = null;
        int allowed = 0;
        for (int i = 0; i < 130 && limited == null; i++) {
            MvcTestResult result = lookup("20 999 999", SECRETARY_A1, ORG_A);
            if (result.getResponse().getStatus() == HttpStatus.OK.value()) {
                allowed++;
            } else {
                limited = result;
            }
        }

        assertThat(allowed).isBetween(60, 120);
        assertProblem(limited, HttpStatus.TOO_MANY_REQUESTS, "request.rateLimited");
        assertThat(limited.getResponse().getHeader("Retry-After")).isNotBlank();
        // per user: another user is not limited
        assertThat(lookup("20 999 999", OWNER_A, ORG_A)).hasStatus(HttpStatus.OK);
        assertThat(fixture.auditRows()).isEmpty();
    }
}
