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
}
