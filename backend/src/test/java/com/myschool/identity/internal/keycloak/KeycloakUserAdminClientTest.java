package com.myschool.identity.internal.keycloak;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.myschool.shared.web.ApiProblemException;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

/** AC-11: Keycloak admin adapter (read, keep other attributes, PUT) and its failure mapping. */
@ExtendWith(OutputCaptureExtension.class)
class KeycloakUserAdminClientTest {

    private static final String BASE = "http://keycloak.test/admin/realms/myschool";
    private static final String SUB = "0193b1c2-7a00-7000-8000-000000000104";
    private static final UUID USER_ID = UUID.fromString("0193b1c2-7a00-7000-8000-000000000204");
    private static final UUID TENANT = UUID.fromString("0193b1c2-7a00-7000-8000-00000000000b");

    private MockRestServiceServer server;
    private KeycloakUserAdminClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(BASE);
        server = MockRestServiceServer.bindTo(builder).build();
        client = new KeycloakUserAdminClient(builder.build());
    }

    // AC-11: GET then PUT the full representation, keeping the other attributes
    @Test
    void setActiveTenant_existingUser_putsUserWithNewAttributeAndKeepsOthers() {
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {"id":"%s","username":"teacher@myschool.local","email":"teacher@myschool.local",
                         "firstName":"Karim","lastName":"Haddad","enabled":true,
                         "attributes":{"locale":["ar"],"active_tenant_id":["0193b1c2-7a00-7000-8000-00000000000a"]}}
                        """.formatted(SUB), MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(jsonPath("$.username").value("teacher@myschool.local"))
                .andExpect(jsonPath("$.firstName").value("Karim"))
                .andExpect(jsonPath("$.attributes.locale[0]").value("ar"))
                .andExpect(jsonPath("$.attributes.active_tenant_id[0]").value(TENANT.toString()))
                .andExpect(jsonPath("$.attributes.active_tenant_id.length()").value(1))
                .andRespond(withNoContent());

        client.setActiveTenant(USER_ID, SUB, TENANT);

        server.verify();
    }

    @Test
    void setActiveTenant_userWithoutAttributes_addsAttribute() {
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andRespond(
                        withSuccess("{\"id\":\"%s\",\"username\":\"u\"}".formatted(SUB), MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(jsonPath("$.attributes.active_tenant_id[0]").value(TENANT.toString()))
                .andRespond(withNoContent());

        client.setActiveTenant(USER_ID, SUB, TENANT);

        server.verify();
    }

    // F-007 G3 fallback: locale written with the same read-modify-write, other attributes kept
    @Test
    void setLocale_existingUser_putsNewLocaleAndKeepsOtherAttributes() {
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {"id":"%s","username":"teacher@myschool.local","email":"teacher@myschool.local",
                         "firstName":"Karim","enabled":true,
                         "attributes":{"locale":["ar"],"active_tenant_id":["%s"]}}
                        """.formatted(SUB, TENANT), MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(jsonPath("$.firstName").value("Karim"))
                .andExpect(jsonPath("$.attributes.locale[0]").value("fr"))
                .andExpect(jsonPath("$.attributes.locale.length()").value(1))
                .andExpect(jsonPath("$.attributes.active_tenant_id[0]").value(TENANT.toString()))
                .andRespond(withNoContent());

        client.setLocale(USER_ID, SUB, "fr");

        server.verify();
    }

    // F-007 G3 fallback: same failure mapping as the active tenant (503 identity.providerUnavailable)
    @Test
    void setLocale_keycloak500_throwsProviderUnavailable() {
        server.expect(requestTo(BASE + "/users/" + SUB)).andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR));

        assertThatThrownBy(() -> client.setLocale(USER_ID, SUB, "ar"))
                .isInstanceOfSatisfying(
                        ApiProblemException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        server.verify();
    }

    // AC-11: Keycloak 5xx -> 503 identity.providerUnavailable, no PUT
    @Test
    void setActiveTenant_keycloak500_throwsProviderUnavailable() {
        server.expect(requestTo(BASE + "/users/" + SUB)).andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR));

        assertProviderUnavailable();
        server.verify();
    }

    // AC-11: misconfigured service account (403 on PUT) -> 503
    @Test
    void setActiveTenant_putForbidden_throwsProviderUnavailable() {
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andRespond(withSuccess("{\"id\":\"%s\"}".formatted(SUB), MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/users/" + SUB))
                .andExpect(method(HttpMethod.PUT))
                .andRespond(withStatus(HttpStatus.FORBIDDEN));

        assertProviderUnavailable();
        server.verify();
    }

    // user missing in Keycloak: an inconsistency, not a client error -> 503
    @Test
    void setActiveTenant_userMissing_throwsProviderUnavailable() {
        server.expect(requestTo(BASE + "/users/" + SUB)).andRespond(withStatus(HttpStatus.NOT_FOUND));

        assertProviderUnavailable();
    }

    // logs reference our app_user id, never the Keycloak subject
    @Test
    void setActiveTenant_failure_logsAppUserIdNotKeycloakSubject(CapturedOutput output) {
        server.expect(requestTo(BASE + "/users/" + SUB)).andRespond(withStatus(HttpStatus.BAD_GATEWAY));

        assertProviderUnavailable();
        assertThat(output.getAll()).contains(USER_ID.toString()).contains("502").doesNotContain(SUB);
    }

    @Test
    void adminBaseUrl_issuer_insertsAdminSegment() {
        assertThat(KeycloakAdminConfiguration.adminBaseUrl("http://localhost:8180/realms/myschool"))
                .isEqualTo("http://localhost:8180/admin/realms/myschool");
        assertThatThrownBy(() -> KeycloakAdminConfiguration.adminBaseUrl("http://localhost:8180/"))
                .isInstanceOf(IllegalStateException.class);
    }

    private void assertProviderUnavailable() {
        assertThatThrownBy(() -> client.setActiveTenant(USER_ID, SUB, TENANT))
                .isInstanceOfSatisfying(ApiProblemException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getCode()).isEqualTo("identity.providerUnavailable");
                });
    }

    // ------------------------------------------------------------------ F-004 account setup

    // F-004 AC-3: exact email search, id of the matching user
    @Test
    void findUserIdByEmail_match_returnsId() {
        server.expect(requestTo(BASE + "/users?email=owner%2Bx%40example.tn&exact=true"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        "[{\"id\":\"kc-1\",\"email\":\"owner+x@example.tn\"}]", MediaType.APPLICATION_JSON));

        assertThat(client.findUserIdByEmail("owner+x@example.tn")).contains("kc-1");
    }

    @Test
    void findUserIdByEmail_none_empty() {
        server.expect(requestTo(BASE + "/users?email=owner%40example.tn&exact=true"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        assertThat(client.findUserIdByEmail("owner@example.tn")).isEmpty();
    }

    // F-004 AC-3 / design 8: username = email, verified (design 6.4 fallback), locale, never roles/groups/credentials
    @Test
    void createUser_created_returnsIdFromLocationAndSendsNoRoles() {
        server.expect(requestTo(BASE + "/users"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.username").value("owner@example.tn"))
                .andExpect(jsonPath("$.email").value("owner@example.tn"))
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.emailVerified").value(true))
                .andExpect(jsonPath("$.attributes.locale[0]").value("ar"))
                .andExpect(jsonPath("$.realmRoles").doesNotExist())
                .andExpect(jsonPath("$.clientRoles").doesNotExist())
                .andExpect(jsonPath("$.groups").doesNotExist())
                .andExpect(jsonPath("$.credentials").doesNotExist())
                .andRespond(withStatus(HttpStatus.CREATED).location(java.net.URI.create(BASE + "/users/new-kc-id")));

        assertThat(client.createUser("owner@example.tn", "ar")).isEqualTo("new-kc-id");
        assertThat(KeycloakUserAdminClient.newUserRepresentation("a@b.tn", "fr"))
                .containsOnlyKeys("username", "email", "enabled", "emailVerified", "attributes");
    }

    // F-004 design 6.4: a concurrent creation (409) is resolved by reading the user
    @Test
    void createUser_conflict_rereadsExistingUser() {
        server.expect(requestTo(BASE + "/users")).andRespond(withStatus(HttpStatus.CONFLICT));
        server.expect(requestTo(BASE + "/users?email=owner%40example.tn&exact=true"))
                .andRespond(
                        withSuccess("[{\"id\":\"kc-2\",\"email\":\"owner@example.tn\"}]", MediaType.APPLICATION_JSON));

        assertThat(client.createUser("owner@example.tn", "fr")).isEqualTo("kc-2");
    }

    // F-004 AC-3: client_id, encoded redirect_uri, lifespan, actions body
    @Test
    void executeActionsEmail_put_sendsActionsAndRedirect() {
        String redirect = "http://localhost:3000/fr/invitations/" + "a".repeat(43) + "/accept";
        server.expect(requestTo(BASE + "/users/kc-1/execute-actions-email?client_id=myschool-web&redirect_uri="
                        + java.net.URLEncoder.encode(redirect, java.nio.charset.StandardCharsets.UTF_8)
                        + "&lifespan=86400"))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(jsonPath("$[0]").value("UPDATE_PROFILE"))
                .andExpect(jsonPath("$[1]").value("UPDATE_PASSWORD"))
                .andRespond(withNoContent());

        client.executeActionsEmail(
                "kc-1",
                java.util.List.of(KeycloakUserAdminClient.UPDATE_PROFILE, KeycloakUserAdminClient.UPDATE_PASSWORD),
                "myschool-web",
                redirect,
                86400);

        server.verify();
    }

    // F-004: Keycloak failure -> 503, no email nor Keycloak id in logs
    @Test
    void executeActionsEmail_serverError_503WithoutPersonalData(CapturedOutput output) {
        server.expect(requestTo(org.hamcrest.Matchers.startsWith(BASE + "/users/kc-secret-id/")))
                .andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR));

        assertThatThrownBy(() -> client.executeActionsEmail(
                        "kc-secret-id", java.util.List.of("UPDATE_PASSWORD"), "myschool-web", "http://x/y", 60))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("code", "identity.providerUnavailable");
        assertThat(output.getAll()).contains("status 500").doesNotContain("kc-secret-id");
    }
}
