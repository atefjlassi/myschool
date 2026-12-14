package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** Decision 2 / Gate 2: PUT /api/v1/me/preferred-locale. */
@TenantIsolationTest
@RequiredArgsConstructor
class PreferredLocaleControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    @Test
    void setPreferredLocale_ar_204AndReturnedByMe() {
        assertThat(put(fixture.bearer(OWNER_A, ORG_A), "{\"locale\":\"ar\"}")).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A)))
                .bodyJson()
                .extractingPath("$.user.preferredLocale")
                .isEqualTo("ar");
        // only the caller's row changed
        assertThat(fixture.owner()
                        .sql("SELECT preferred_locale FROM app_user WHERE id = ?")
                        .param(OWNER_B.id())
                        .query(String.class)
                        .single())
                .isEqualTo("fr");
    }

    @Test
    void setPreferredLocale_unsupportedLocale_400() {
        assertProblem(
                put(fixture.bearer(OWNER_A, ORG_A), "{\"locale\":\"en\"}"),
                HttpStatus.BAD_REQUEST,
                "request.malformed");
    }

    @Test
    void setPreferredLocale_missingLocale_400RequestInvalid() {
        assertProblem(put(fixture.bearer(OWNER_A, ORG_A), "{}"), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    @Test
    void setPreferredLocale_noToken_401() {
        assertProblem(
                mvc.put()
                        .uri("/api/v1/me/preferred-locale")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"locale\":\"ar\"}")
                        .exchange(),
                HttpStatus.UNAUTHORIZED,
                "auth.unauthenticated");
    }

    private MvcTestResult put(String authorization, String body) {
        return mvc.put()
                .uri("/api/v1/me/preferred-locale")
                .header(HttpHeaders.AUTHORIZATION, authorization)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .exchange();
    }
}
