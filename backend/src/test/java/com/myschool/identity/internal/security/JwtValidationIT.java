package com.myschool.identity.internal.security;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TestJwtIssuer;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** AC-7: issuer, audience, signature and expiry are validated; anything invalid is 401. */
@TenantIsolationTest
@RequiredArgsConstructor
class JwtValidationIT {

    private final TenantFixture fixture;
    private final TestJwtIssuer jwtIssuer;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-7
    @Test
    void me_missingToken_401Unauthenticated() {
        MvcTestResult result = mvc.get().uri("/api/v1/me").exchange();

        assertProblem(result, HttpStatus.UNAUTHORIZED, "auth.unauthenticated");
        assertThat(result).headers().containsHeader(HttpHeaders.WWW_AUTHENTICATE);
    }

    // AC-7
    @Test
    void me_badSignature_401() {
        assertProblem(
                me("Bearer " + jwtIssuer.tokenSignedByUnknownKey(c -> c.subject(OWNER_A.sub()))),
                HttpStatus.UNAUTHORIZED,
                "auth.unauthenticated");
    }

    // AC-7
    @Test
    void me_wrongIssuer_401() {
        assertProblem(
                me("Bearer "
                        + jwtIssuer.token(c -> c.subject(OWNER_A.sub()).issuer("http://evil.test/realms/myschool"))),
                HttpStatus.UNAUTHORIZED,
                "auth.unauthenticated");
    }

    // AC-7
    @Test
    void me_wrongAudience_401() {
        assertProblem(
                me("Bearer " + jwtIssuer.token(c -> c.subject(OWNER_A.sub()).audience(List.of("account")))),
                HttpStatus.UNAUTHORIZED,
                "auth.unauthenticated");
    }

    // AC-7: expired beyond the 60 s clock skew
    @Test
    void me_expiredToken_401() {
        Instant now = Instant.now();
        assertProblem(
                me("Bearer "
                        + jwtIssuer.token(c -> c.subject(OWNER_A.sub())
                                .issueTime(Date.from(now.minusSeconds(600)))
                                .expirationTime(Date.from(now.minusSeconds(120))))),
                HttpStatus.UNAUTHORIZED,
                "auth.unauthenticated");
    }

    // AC-7
    @Test
    void me_garbageToken_401() {
        assertProblem(me("Bearer not.a.jwt"), HttpStatus.UNAUTHORIZED, "auth.unauthenticated");
    }

    // AC-7: a token without a (non-blank) subject identifies nobody
    @Test
    void me_missingOrBlankSubject_401() {
        assertProblem(
                me("Bearer " + jwtIssuer.token(c -> c.claim("email", OWNER_A.email()))),
                HttpStatus.UNAUTHORIZED,
                "auth.unauthenticated");
        assertProblem(
                me("Bearer " + jwtIssuer.token(c -> c.subject("  "))), HttpStatus.UNAUTHORIZED, "auth.unauthenticated");
    }

    // AC-7: tenant endpoints also 401 without token (before any tenant check)
    @Test
    void tenantEndpoint_missingToken_401() {
        assertProblem(
                mvc.get().uri("/api/v1/test/tenant-probe").exchange(), HttpStatus.UNAUTHORIZED, "auth.unauthenticated");
    }

    // AC-7: a valid token is accepted
    @Test
    void me_validToken_200() {
        assertThat(me(fixture.bearer(OWNER_A, ORG_A))).hasStatus(HttpStatus.OK);
    }

    // AC-7: system/info stays public
    @Test
    void systemInfo_noToken_200() {
        assertThat(mvc.get().uri("/api/v1/system/info")).hasStatus(HttpStatus.OK);
    }

    // design 5.1: anything outside the listed paths is denied (fail closed)
    @Test
    void unknownPath_validToken_403AuthForbidden() {
        assertProblem(
                mvc.get()
                        .uri("/internal/anything")
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A))
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    private MvcTestResult me(String authorization) {
        return mvc.get()
                .uri("/api/v1/me")
                .header(HttpHeaders.AUTHORIZATION, authorization)
                .exchange();
    }
}
