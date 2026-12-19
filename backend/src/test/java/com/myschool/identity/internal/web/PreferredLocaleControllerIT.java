package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** Decision 2 / Gate 2: PUT /api/v1/me/preferred-locale; F-007 G3 fallback: also the Keycloak locale. */
@TenantIsolationTest
@RequiredArgsConstructor
class PreferredLocaleControllerIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @MockitoBean
    private KeycloakUserAdminClient keycloakUserAdminClient;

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

    // F-007 G3 fallback: success -> both stores written: the caller's Keycloak locale and the app preference
    @Test
    void setPreferredLocale_ar_keycloakLocaleAndPreferenceWritten() {
        assertThat(put(fixture.bearer(OWNER_A, ORG_A), "{\"locale\":\"ar\"}")).hasStatus(HttpStatus.NO_CONTENT);

        verify(keycloakUserAdminClient).setLocale(OWNER_A.id(), OWNER_A.sub(), "ar");
        assertThat(storedPreference(OWNER_A.id())).isEqualTo("ar");
    }

    // F-007 review (fail closed): Keycloak down -> 503 identity.providerUnavailable, preference unchanged
    @Test
    void setPreferredLocale_keycloakUnavailable_503AndPreferenceUnchanged() {
        willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"))
                .given(keycloakUserAdminClient)
                .setLocale(any(), anyString(), anyString());

        assertProblem(
                put(fixture.bearer(OWNER_A, ORG_A), "{\"locale\":\"ar\"}"),
                HttpStatus.SERVICE_UNAVAILABLE,
                "identity.providerUnavailable");

        assertThat(storedPreference(OWNER_A.id())).isEqualTo("fr");
    }

    @Test
    void setPreferredLocale_unsupportedLocale_400() {
        assertProblem(
                put(fixture.bearer(OWNER_A, ORG_A), "{\"locale\":\"en\"}"),
                HttpStatus.BAD_REQUEST,
                "request.malformed");
        verifyNoInteractions(keycloakUserAdminClient);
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

    private String storedPreference(UUID userId) {
        return fixture.owner()
                .sql("SELECT preferred_locale FROM app_user WHERE id = ?")
                .param(userId)
                .query(String.class)
                .single();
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
