package com.myschool.identity.internal.keycloak;

import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
                existing.forEach((key, value) -> attributes.put(String.valueOf(key), value));
            }
            attributes.put(ACTIVE_TENANT_ATTRIBUTE, List.of(tenantId.toString()));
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

    private static ApiProblemException unavailable(Exception cause) {
        return new ApiProblemException(
                HttpStatus.SERVICE_UNAVAILABLE,
                ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE,
                "Keycloak admin API unavailable",
                cause);
    }
}
