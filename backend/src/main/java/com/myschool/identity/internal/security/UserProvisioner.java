package com.myschool.identity.internal.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.myschool.identity.internal.domain.AppUser;
import java.time.Duration;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * Just-in-time user provisioning (AC-8): {@code app_user} is created on the first authenticated call
 * and updated when the token's email/name change. Concurrency-safe ({@code INSERT ... ON CONFLICT}),
 * and cached ({@code sub -> userId, claims hash}, 5 min) so steady state costs no DB write.
 */
@Component
@RequiredArgsConstructor
public class UserProvisioner {

    static final Duration CACHE_TTL = Duration.ofMinutes(5);
    static final int MAX_DISPLAY_NAME = 200;
    static final int MAX_EMAIL = 320;

    private static final String UPSERT = """
            INSERT INTO app_user (keycloak_sub, email, display_name, preferred_locale)
            VALUES (:sub, :email, :displayName, :locale)
            ON CONFLICT (keycloak_sub) DO UPDATE
               SET email = EXCLUDED.email, display_name = EXCLUDED.display_name,
                   updated_at = now(), version = app_user.version + 1
             WHERE (app_user.email, app_user.display_name) IS DISTINCT FROM (EXCLUDED.email, EXCLUDED.display_name)
            RETURNING id
            """;

    private record Provisioned(UUID userId, int claimsHash) {}

    private final JdbcClient jdbcClient;
    private final Cache<String, Provisioned> cache = Caffeine.newBuilder()
            .expireAfterWrite(CACHE_TTL)
            .maximumSize(10_000)
            .build();

    /** @return our {@code app_user.id} for the token's {@code sub} */
    public UUID ensureUser(Jwt jwt) {
        String sub = jwt.getSubject();
        String email = truncate(jwt.getClaimAsString("email"), MAX_EMAIL);
        String displayName = truncate(displayName(jwt), MAX_DISPLAY_NAME);
        int claimsHash = Objects.hash(email, displayName);

        Provisioned cached = cache.getIfPresent(sub);
        if (cached != null && cached.claimsHash() == claimsHash) {
            return cached.userId();
        }
        Optional<UUID> upserted = jdbcClient
                .sql(UPSERT)
                .param("sub", sub)
                .param("email", email)
                .param("displayName", displayName)
                .param("locale", locale(jwt))
                .query(UUID.class)
                .optional();
        // No row returned: the user exists and nothing changed (the conditional DO UPDATE was skipped).
        UUID userId = upserted.orElseGet(() -> jdbcClient
                .sql("SELECT id FROM app_user WHERE keycloak_sub = :sub")
                .param("sub", sub)
                .query(UUID.class)
                .single());
        cache.put(sub, new Provisioned(userId, claimsHash));
        return userId;
    }

    /** Forgets the cached state (tests, future profile sync). */
    public void invalidate(String sub) {
        cache.invalidate(sub);
    }

    public void invalidateAll() {
        cache.invalidateAll();
    }

    private static String displayName(Jwt jwt) {
        String name = jwt.getClaimAsString("name");
        if (name != null && !name.isBlank()) {
            return name.strip();
        }
        String username = jwt.getClaimAsString("preferred_username");
        return username != null && !username.isBlank() ? username.strip() : jwt.getSubject();
    }

    private static String locale(Jwt jwt) {
        String locale = jwt.getClaimAsString("locale");
        return AppUser.LOCALE_AR.equals(locale) ? AppUser.LOCALE_AR : AppUser.LOCALE_FR;
    }

    private static String truncate(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }
}
