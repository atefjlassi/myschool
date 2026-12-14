package com.myschool.identity.internal.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TestJwtIssuer;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** AC-8: app_user is created/updated just-in-time from token claims on the first authenticated call. */
@TenantIsolationTest
@RequiredArgsConstructor
class UserProvisioningIT {

    private final TenantFixture fixture;
    private final TestJwtIssuer jwtIssuer;
    private final JwtDecoder jwtDecoder;
    private final UserProvisioner userProvisioner;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-8: first call inserts (locale from the token's locale claim)
    @Test
    void me_firstCallOfNewUser_insertsAppUser() {
        String sub = "kc-" + UUID.randomUUID();
        String token = jwtIssuer.token(c -> c.subject(sub)
                .claim("email", "new.user@test.local")
                .claim("name", "New User")
                .claim("locale", "ar"));

        assertThat(mvc.get().uri("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.user.displayName").isEqualTo("New User");
                    assertThat(json).extractingPath("$.user.preferredLocale").isEqualTo("ar");
                    assertThat(json).extractingPath("$.organizations").asArray().isEmpty();
                });
        assertThat(row(sub))
                .containsEntry("email", "new.user@test.local")
                .containsEntry("display_name", "New User")
                .containsEntry("preferred_locale", "ar");
    }

    // AC-8: changed claims update email/name
    @Test
    void ensureUser_changedClaims_updatesEmailAndDisplayName() {
        String sub = "kc-" + UUID.randomUUID();
        UUID first = userProvisioner.ensureUser(jwt(sub, "a@test.local", "Name A"));
        UUID second = userProvisioner.ensureUser(jwt(sub, "b@test.local", "Name B"));

        assertThat(second).isEqualTo(first);
        assertThat(row(sub))
                .containsEntry("email", "b@test.local")
                .containsEntry("display_name", "Name B")
                .containsEntry("version", 1L);
    }

    // AC-8: unchanged claims cause no write (cached, and the conditional upsert skips the update)
    @Test
    void ensureUser_unchangedClaims_noUpdate() {
        String sub = "kc-" + UUID.randomUUID();
        userProvisioner.ensureUser(jwt(sub, "a@test.local", "Name A"));
        userProvisioner.ensureUser(jwt(sub, "a@test.local", "Name A"));
        userProvisioner.invalidate(sub);
        userProvisioner.ensureUser(jwt(sub, "a@test.local", "Name A"));

        assertThat(row(sub)).containsEntry("version", 0L);
    }

    // AC-8: fixture (or seed) users keep their id: the upsert matches on keycloak_sub
    @Test
    void ensureUser_existingSub_returnsExistingId() {
        assertThat(userProvisioner.ensureUser(jwt(
                        TenantFixture.OWNER_A.sub(),
                        TenantFixture.OWNER_A.email(),
                        TenantFixture.OWNER_A.displayName())))
                .isEqualTo(TenantFixture.OWNER_A.id());
    }

    // AC-8: 10 concurrent first calls -> exactly one row
    @Test
    void ensureUser_tenConcurrentFirstCalls_createsOneRow() throws Exception {
        String sub = "kc-" + UUID.randomUUID();
        Jwt jwt = jwt(sub, "c@test.local", "Concurrent");
        CountDownLatch start = new CountDownLatch(1);
        Callable<UUID> call = () -> {
            start.await();
            return userProvisioner.ensureUser(jwt);
        };
        Set<UUID> ids;
        try (ExecutorService pool = Executors.newFixedThreadPool(10)) {
            List<Future<UUID>> futures =
                    IntStream.range(0, 10).mapToObj(i -> pool.submit(call)).toList();
            start.countDown();
            ids = futures.stream()
                    .map(future -> {
                        try {
                            return future.get();
                        } catch (Exception e) {
                            throw new IllegalStateException(e);
                        }
                    })
                    .collect(Collectors.toSet());
        }

        assertThat(ids).hasSize(1);
        assertThat(fixture.owner()
                        .sql("SELECT count(*) FROM app_user WHERE keycloak_sub = ?")
                        .param(sub)
                        .query(Long.class)
                        .single())
                .isEqualTo(1L);
    }

    private Jwt jwt(String sub, String email, String name) {
        return jwtDecoder.decode(
                jwtIssuer.token(c -> c.subject(sub).claim("email", email).claim("name", name)));
    }

    private Map<String, Object> row(String sub) {
        return fixture.owner()
                .sql("SELECT email, display_name, preferred_locale, version FROM app_user WHERE keycloak_sub = ?")
                .param(sub)
                .query()
                .singleRow();
    }
}
