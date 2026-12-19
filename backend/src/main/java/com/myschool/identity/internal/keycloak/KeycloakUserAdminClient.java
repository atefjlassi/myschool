package com.myschool.identity.internal.keycloak;

import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.core.OAuth2AuthorizationException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * Keycloak Admin REST adapter (F-002 design section 6), via {@link RestClient} with the {@code
 * myschool-backend} service account (client credentials). No keycloak-admin-client dependency.
 *
 * <p>Base URL: {@code <keycloak>/admin/realms/<realm>}. Any Keycloak failure (5xx, timeout, 401/403
 * misconfigured service account, 404 inconsistency) becomes {@code 503 identity.providerUnavailable};
 * logs contain our user id and the HTTP status only (never the Keycloak subject).
 */
@Slf4j
@RequiredArgsConstructor
public class KeycloakUserAdminClient {

    public static final String ACTIVE_TENANT_ATTRIBUTE = "active_tenant_id";

    /** Keycloak's own user attribute for the preferred language (read by the {@code profile} scope mapper). */
    public static final String LOCALE_ATTRIBUTE = "locale";

    private static final ParameterizedTypeReference<Map<String, Object>> USER_REPRESENTATION =
            new ParameterizedTypeReference<>() {};

    private final RestClient restClient;

    /**
     * Stores {@code tenantId} as the user's {@code active_tenant_id} attribute, read by the {@code
     * tenant_id} protocol mapper at the next token refresh. Admin PUT replaces the whole attribute
     * map, so the user is read first and every other attribute is kept.
     *
     * @param userId our {@code app_user.id}, the only user reference written to logs
     * @param subject Keycloak user id (JWT {@code sub}), used in the Admin API URL only
     */
    public void setActiveTenant(UUID userId, String subject, UUID tenantId) {
        setAttribute(userId, subject, ACTIVE_TENANT_ATTRIBUTE, tenantId.toString());
    }

    /**
     * Stores {@code locale} as the user's Keycloak {@code locale} attribute (F-007 G3 fallback): Keycloak
     * pages, e-mails and the ID-token {@code locale} claim then follow the app preference. Same
     * read-modify-write and failure mapping as {@link #setActiveTenant}.
     */
    public void setLocale(UUID userId, String subject, String locale) {
        setAttribute(userId, subject, LOCALE_ATTRIBUTE, locale);
    }

    private void setAttribute(UUID userId, String subject, String name, String value) {
        try {
            Map<String, Object> user = restClient
                    .get()
                    .uri("/users/{id}", subject)
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(USER_REPRESENTATION);
            if (user == null) {
                throw new IllegalStateException("Empty user representation");
            }
            Map<String, Object> attributes = new LinkedHashMap<>();
            if (user.get("attributes") instanceof Map<?, ?> existing) {
                existing.forEach((key, values) -> attributes.put(String.valueOf(key), values));
            }
            attributes.put(name, List.of(value));
            Map<String, Object> update = new LinkedHashMap<>(user);
            update.put("attributes", attributes);
            restClient
                    .put()
                    .uri("/users/{id}", subject)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(update)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                log.error("Keycloak user missing for user {} (inconsistency), status 404", userId);
            } else {
                log.warn(
                        "Keycloak admin API failed for user {}, status {}",
                        userId,
                        e.getStatusCode().value());
            }
            throw unavailable(e);
        } catch (RestClientException | OAuth2AuthorizationException | IllegalStateException e) {
            log.warn(
                    "Keycloak admin API unavailable for user {}: {}",
                    userId,
                    e.getClass().getSimpleName());
            throw unavailable(e);
        }
    }

    // ---------------------------------------------------------------- F-004 invitation account setup

    /** Keycloak required actions sent by {@link #executeActionsEmail}. */
    public static final String UPDATE_PROFILE = "UPDATE_PROFILE";

    public static final String UPDATE_PASSWORD = "UPDATE_PASSWORD";

    private static final ParameterizedTypeReference<List<Map<String, Object>>> USER_LIST =
            new ParameterizedTypeReference<>() {};

    /**
     * Keycloak id of the user whose email is exactly {@code email} (case-insensitive), if any. Logs
     * never contain the email or the Keycloak id.
     */
    public Optional<String> findUserIdByEmail(String email) {
        try {
            List<Map<String, Object>> users = restClient
                    .get()
                    .uri(uri -> uri.path("/users")
                            .queryParam("email", "{email}")
                            .queryParam("exact", "true")
                            .build(email))
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(USER_LIST);
            if (users == null) {
                return Optional.empty();
            }
            return users.stream()
                    .filter(user -> user.get("email") instanceof String value && value.equalsIgnoreCase(email))
                    .map(user -> String.valueOf(user.get("id")))
                    .findFirst();
        } catch (RestClientResponseException e) {
            log.warn(
                    "Keycloak admin API failed (find user by email), status {}",
                    e.getStatusCode().value());
            throw unavailable(e);
        } catch (RestClientException | OAuth2AuthorizationException e) {
            log.warn(
                    "Keycloak admin API unavailable (find user by email): {}",
                    e.getClass().getSimpleName());
            throw unavailable(e);
        }
    }

    /**
     * Creates an enabled user {@code username = email}, email marked verified, attribute {@code locale}; no
     * credentials, no realm/client roles, no groups (ADR-0011). A concurrent creation ({@code 409}) is
     * resolved by reading the existing user.
     *
     * @return the Keycloak id of the (new or concurrently created) user
     */
    public String createUser(String email, String locale) {
        try {
            var response = restClient
                    .post()
                    .uri("/users")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(newUserRepresentation(email, locale))
                    .retrieve()
                    .toBodilessEntity();
            URI location = response.getHeaders().getLocation();
            if (location == null) {
                throw new IllegalStateException("Keycloak did not return the new user location");
            }
            String path = location.getPath();
            return path.substring(path.lastIndexOf('/') + 1);
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == HttpStatus.CONFLICT.value()) {
                return findUserIdByEmail(email).orElseThrow(() -> unavailable(e));
            }
            log.warn(
                    "Keycloak admin API failed (create user), status {}",
                    e.getStatusCode().value());
            throw unavailable(e);
        } catch (RestClientException | OAuth2AuthorizationException | IllegalStateException e) {
            log.warn(
                    "Keycloak admin API unavailable (create user): {}",
                    e.getClass().getSimpleName());
            throw unavailable(e);
        }
    }

    /** The user representation sent by {@link #createUser}: never roles or groups (unit-tested). */
    static Map<String, Object> newUserRepresentation(String email, String locale) {
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("username", email);
        user.put("email", email);
        user.put("enabled", true);
        // F-004 design 6.4 fallback (KeycloakInvitationIT): Keycloak 26.8 does not mark the email verified
        // when the execute-actions link is used. Still safe: the only way to obtain a password is the
        // link sent to that mailbox (no credentials are created here).
        user.put("emailVerified", true);
        user.put("attributes", Map.of(LOCALE_ATTRIBUTE, List.of(locale)));
        return user;
    }

    /**
     * Asks Keycloak to email the user a link performing {@code actions} (in the user's locale), then
     * redirecting to {@code redirectUri} (validated against {@code clientId}'s redirect URIs).
     */
    public void executeActionsEmail(
            String keycloakId, List<String> actions, String clientId, String redirectUri, long lifespanSeconds) {
        try {
            restClient
                    .put()
                    .uri(uri -> uri.path("/users/{id}/execute-actions-email")
                            .queryParam("client_id", "{clientId}")
                            .queryParam("redirect_uri", "{redirectUri}")
                            .queryParam("lifespan", "{lifespan}")
                            .build(keycloakId, clientId, redirectUri, lifespanSeconds))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(actions)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException e) {
            log.warn(
                    "Keycloak admin API failed (execute actions email), status {}",
                    e.getStatusCode().value());
            throw unavailable(e);
        } catch (RestClientException | OAuth2AuthorizationException e) {
            log.warn(
                    "Keycloak admin API unavailable (execute actions email): {}",
                    e.getClass().getSimpleName());
            throw unavailable(e);
        }
    }

    private static ApiProblemException unavailable(Exception cause) {
        return new ApiProblemException(
                HttpStatus.SERVICE_UNAVAILABLE,
                ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE,
                "Keycloak admin API unavailable",
                cause);
    }
}
