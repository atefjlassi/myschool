package com.myschool.identity.internal.keycloak;

import static org.assertj.core.api.Assertions.assertThat;

import dasniko.testcontainers.keycloak.KeycloakContainer;
import java.io.IOException;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.CookieStore;
import java.net.HttpCookie;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * AC-13 / AC-11 against a real Keycloak 26.8.2 with the committed realm files ({@code
 * docker/keycloak}, copied as test resources). Logs in through the real authorization-code + PKCE
 * flow of {@code myschool-web} (password grant is disabled), and proves Decision 3: after the
 * backend adapter changes {@code active_tenant_id}, the refresh-token grant issues the new {@code
 * tenant_id} claim.
 */
class KeycloakRealmIT {

    private static final String REALM = MySchoolKeycloak.REALM;
    private static final String WEB_SECRET = MySchoolKeycloak.WEB_SECRET;
    private static final String BACKEND_SECRET = MySchoolKeycloak.BACKEND_SECRET;
    private static final String REDIRECT_URI = "http://localhost:3000/auth/callback";
    private static final String PASSWORD = "Dev-only-2026!";

    private static final String ORG_A = "0193b1c2-7a00-7000-8000-00000000000a";
    private static final String ORG_B = "0193b1c2-7a00-7000-8000-00000000000b";
    /** F-006: parent@ (PARENT @A and @B) is the dev account with two organizations (ADR-0013). */
    private static final String PARENT_ID = "0193b1c2-7a00-7000-8000-000000000106";

    private static final String MAIL_FROM = MySchoolKeycloak.MAIL_FROM;

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Pattern LOGIN_ACTION = Pattern.compile("action=\"([^\"]*login-actions/authenticate[^\"]*)\"");

    private static KeycloakContainer keycloak;

    @BeforeAll
    static void startKeycloak() {
        keycloak = MySchoolKeycloak.create();
        keycloak.start();
    }

    @AfterAll
    static void stopKeycloak() {
        if (keycloak != null) {
            keycloak.stop();
        }
    }

    // AC-13: realm imported, PKCE S256 advertised
    @Test
    void import_realm_publishesOpenIdConfiguration() throws Exception {
        JsonNode configuration = getJson(keycloak.getOpenIdConfigurationUrl(REALM));

        assertThat(configuration.get("issuer").asString()).endsWith("/realms/" + REALM);
        assertThat(configuration.get("code_challenge_methods_supported").toString())
                .contains("S256");
    }

    // AC-13: owner A's access token carries tenant_id, audience myschool-api, 5 min lifetime
    @Test
    void login_ownerA_accessTokenHasTenantAudienceAndLifetime() throws Exception {
        JsonNode tokens = login("owner.a@myschool.local");
        JsonNode access = claims(tokens.get("access_token").asString());

        assertThat(access.get("tenant_id").asString()).isEqualTo(ORG_A);
        assertThat(access.get("aud").toString()).contains("myschool-api");
        assertThat(access.get("azp").asString()).isEqualTo("myschool-web");
        assertThat(access.get("exp").asLong() - access.get("iat").asLong()).isEqualTo(300);
        assertThat(access.get("sub").asString()).isEqualTo("0193b1c2-7a00-7000-8000-000000000102");
        assertThat(access.path("realm_access").toString()).doesNotContain("PLATFORM_ADMIN");
        // tenant_id is an access-token claim only (not ID token)
        assertThat(claims(tokens.get("id_token").asString()).has("tenant_id")).isFalse();
    }

    // AC-13: PLATFORM_ADMIN realm role reaches the token; admin has no active tenant
    @Test
    void login_platformAdmin_hasRealmRoleAndNoTenant() throws Exception {
        JsonNode access =
                claims(login("admin@myschool.local").get("access_token").asString());

        assertThat(access.path("realm_access").path("roles").toString()).contains("PLATFORM_ADMIN");
        assertThat(access.has("tenant_id")).isFalse();
    }

    // AC-11 / Decision 3 [VERIFY]: attribute change + refresh -> new tenant_id, no re-login
    @Test
    void refresh_afterActiveTenantAttributeChanged_issuesNewTenantClaim() throws Exception {
        JsonNode tokens = login("parent@myschool.local");
        assertThat(claims(tokens.get("access_token").asString())
                        .get("tenant_id")
                        .asString())
                .isEqualTo(ORG_A);

        // the production adapter, authenticated as the myschool-backend service account
        RestClient adminClient = RestClient.builder()
                .baseUrl(keycloak.getAuthServerUrl() + "/admin/realms/" + REALM)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + serviceAccountToken())
                .build();
        new KeycloakUserAdminClient(adminClient).setActiveTenant(UUID.randomUUID(), PARENT_ID, UUID.fromString(ORG_B));

        JsonNode refreshed = tokenRequest(Map.of(
                "grant_type",
                "refresh_token",
                "refresh_token",
                tokens.get("refresh_token").asString(),
                "client_id",
                "myschool-web",
                "client_secret",
                WEB_SECRET));
        assertThat(claims(refreshed.get("access_token").asString())
                        .get("tenant_id")
                        .asString())
                .isEqualTo(ORG_B);

        // the adapter kept the other attributes
        JsonNode user = JSON.readTree(
                adminClient.get().uri("/users/{id}", PARENT_ID).retrieve().body(String.class));
        assertThat(user.path("attributes").path("locale").get(0).asString()).isEqualTo("fr");
        assertThat(user.path("firstName").asString()).isEqualTo("Mounir");
    }

    // AC-13 / design 6: the service account can manage users but nothing else
    @Test
    void serviceAccount_listClients_forbidden() throws Exception {
        HttpResponse<String> response = http().send(
                        HttpRequest.newBuilder(
                                        URI.create(keycloak.getAuthServerUrl() + "/admin/realms/" + REALM + "/clients"))
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + serviceAccountToken())
                                .GET()
                                .build(),
                        HttpResponse.BodyHandlers.ofString());

        assertThat(response.statusCode()).isEqualTo(403);
    }

    // AC-13: myschool-web is standard flow only (no password grant)
    @Test
    void passwordGrant_myschoolWeb_rejected() throws Exception {
        HttpResponse<String> response = postForm(
                tokenEndpoint(),
                Map.of(
                        "grant_type", "password",
                        "client_id", "myschool-web",
                        "client_secret", WEB_SECRET,
                        "username", "owner.a@myschool.local",
                        "password", PASSWORD));

        assertThat(response.statusCode()).isBetween(400, 401);
        assertThat(response.body()).contains("unauthorized_client");
    }

    // AC-13: PKCE is mandatory for myschool-web
    @Test
    void authorize_withoutPkce_rejected() throws Exception {
        String url = keycloak.getAuthServerUrl() + "/realms/" + REALM + "/protocol/openid-connect/auth?"
                + form(Map.of(
                        "client_id", "myschool-web",
                        "response_type", "code",
                        "scope", "openid",
                        "redirect_uri", REDIRECT_URI,
                        "state", "s"));
        HttpResponse<String> response = http().send(
                        HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofString());

        // Keycloak answers with an error redirect (or an error page): never a login form
        String location = response.headers().firstValue("Location").orElse("");
        assertThat(location + response.body()).contains("code_challenge_method");
        assertThat(response.body()).doesNotContain("login-actions/authenticate");
    }

    // --- F-004 AC-14..AC-16 ---------------------------------------------------------------------

    // F-004 AC-14 / AC-16 [VERIFY ${ENV} placeholders in smtpServer]: reset allowed, SMTP from the
    // environment (Mailpit locally), 30-min user action tokens, 24 h admin action tokens, fixed sender,
    // brute-force protection kept, invitation redirect URIs allowed
    @Test
    void realm_resetAllowed_smtpConfigured_userActionTokenLifespan1800() throws Exception {
        JsonNode realm = JSON.readTree(adminClient().get().uri("").retrieve().body(String.class));

        assertThat(realm.get("resetPasswordAllowed").asBoolean()).isTrue();
        assertThat(realm.get("registrationAllowed").asBoolean()).isFalse();
        assertThat(realm.get("actionTokenGeneratedByUserLifespan").asInt()).isEqualTo(1800);
        assertThat(realm.get("actionTokenGeneratedByAdminLifespan").asInt()).isEqualTo(86400);
        assertThat(realm.get("bruteForceProtected").asBoolean()).isTrue();
        // IMP-004: 1 minute after 5 wrong passwords, 15 minutes at most, never for good
        assertThat(realm.get("failureFactor").asInt()).isEqualTo(5);
        assertThat(realm.get("waitIncrementSeconds").asInt()).isEqualTo(60);
        assertThat(realm.get("maxFailureWaitSeconds").asInt()).isEqualTo(900);
        assertThat(realm.get("permanentLockout").asBoolean()).isFalse();
        assertThat(realm.get("emailTheme").asString()).isEqualTo("myschool");
        JsonNode smtp = realm.get("smtpServer");
        assertThat(smtp.get("host").asString()).isEqualTo("mailpit");
        assertThat(smtp.get("port").asString()).isEqualTo("1025");
        assertThat(smtp.get("from").asString()).isEqualTo(MAIL_FROM);
        assertThat(smtp.get("fromDisplayName").asString()).isEqualTo("MySchool");
        assertThat(smtp.get("starttls").asString()).isEqualTo("false");
        assertThat(smtp.get("auth").asString()).isEqualTo("false");
        assertThat(smtp.toString()).doesNotContain("${");

        // Invitation redirect URIs live on a dedicated no-flow client, not on the login client
        JsonNode web = client("myschool-web");
        assertThat(web.get("redirectUris").toString()).doesNotContain("invitations");
        JsonNode invitations = client("myschool-invitations");
        assertThat(invitations.get("redirectUris").toString())
                .contains("http://localhost:3000/fr/invitations/*", "http://localhost:3000/ar/invitations/*");
        assertThat(invitations.get("standardFlowEnabled").asBoolean()).isFalse();
        assertThat(invitations.get("implicitFlowEnabled").asBoolean()).isFalse();
        assertThat(invitations.get("directAccessGrantsEnabled").asBoolean()).isFalse();
        assertThat(invitations.get("serviceAccountsEnabled").asBoolean()).isFalse();
    }

    // F-004 (review): the invitation client cannot start a login (no standard flow)
    @Test
    void invitationClient_authorizationRequest_refused() throws Exception {
        HttpResponse<String> response = HttpClient.newHttpClient()
                .send(
                        HttpRequest.newBuilder(URI.create(keycloak.getAuthServerUrl() + "/realms/" + REALM
                                        + "/protocol/openid-connect/auth?response_type=code&client_id=myschool-invitations"
                                        + "&scope=openid&redirect_uri="
                                        + URLEncoder.encode(
                                                "http://localhost:3000/fr/invitations/x/accept",
                                                StandardCharsets.UTF_8)))
                                .GET()
                                .build(),
                        HttpResponse.BodyHandlers.ofString());

        // either an error page or a redirect back with error=unauthorized_client; never the login form
        String location = response.headers().firstValue("Location").orElse("");
        assertThat(response.body()).doesNotContain("name=\"password\"");
        assertThat(location).doesNotContain("/login-actions/");
        if (response.statusCode() == 302) {
            assertThat(location).contains("error=unauthorized_client");
        } else {
            assertThat(response.statusCode()).isEqualTo(400);
        }
    }

    private JsonNode client(String clientId) throws Exception {
        return JSON.readTree(adminClient()
                        .get()
                        .uri("/clients?clientId={id}", clientId)
                        .retrieve()
                        .body(String.class))
                .get(0);
    }

    // F-004 AC-15: realm password policy
    @Test
    void realm_passwordPolicy_lengthNotUsernameNotEmailHistory() throws Exception {
        JsonNode realm = JSON.readTree(adminClient().get().uri("").retrieve().body(String.class));

        assertThat(realm.get("passwordPolicy").asString())
                .isEqualTo("length(10) and maxLength(128) and notUsername and notEmail and passwordHistory(3)");
    }

    // F-004 AC-15: the policy also applies to admin-set passwords (the backend's service account)
    @Test
    void adminResetPassword_violations_400() throws Exception {
        RestClient service = serviceAccountClient();
        String username = "policy-user-" + UUID.randomUUID().toString().substring(0, 8);
        String email = username + "@policy.test";
        service.post()
                .uri("/users")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(Map.of("username", username, "email", email, "enabled", true))
                .retrieve()
                .toBodilessEntity();
        String id = JSON.readTree(service.get()
                        .uri("/users?username={u}&exact=true", username)
                        .retrieve()
                        .body(String.class))
                .get(0)
                .get("id")
                .asString();

        assertThat(resetPassword(service, id, "Short-9ch")).contains("invalidPasswordMinLengthMessage");
        assertThat(resetPassword(service, id, "A1-" + "x".repeat(126))).contains("invalidPasswordMaxLengthMessage");
        assertThat(resetPassword(service, id, username)).contains("invalidPasswordNotUsernameMessage");
        assertThat(resetPassword(service, id, email)).contains("invalidPasswordNotEmailMessage");
        assertThat(resetPassword(service, id, "First-pass-2026!")).isEqualTo("204");
        assertThat(resetPassword(service, id, "Second-pass-2026!")).isEqualTo("204");
        assertThat(resetPassword(service, id, "First-pass-2026!")).contains("invalidPasswordHistoryMessage");
    }

    /** "204" on success, otherwise the error body. */
    private static String resetPassword(RestClient service, String userId, String password) {
        return service.put()
                .uri("/users/{id}/reset-password", userId)
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(Map.of("type", "password", "value", password, "temporary", false))
                .exchange((request, response) -> response.getStatusCode().value() == 204
                        ? "204"
                        : new String(response.getBody().readAllBytes(), StandardCharsets.UTF_8));
    }

    private static RestClient serviceAccountClient() throws Exception {
        return RestClient.builder()
                .baseUrl(keycloak.getAuthServerUrl() + "/admin/realms/" + REALM)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + serviceAccountToken())
                .build();
    }

    /** Master-realm administrator (the service account cannot read realm settings). */
    private static RestClient adminClient() throws Exception {
        HttpResponse<String> response = postForm(
                keycloak.getAuthServerUrl() + "/realms/master/protocol/openid-connect/token",
                Map.of(
                        "grant_type",
                        "password",
                        "client_id",
                        "admin-cli",
                        "username",
                        keycloak.getAdminUsername(),
                        "password",
                        keycloak.getAdminPassword()));
        assertThat(response.statusCode()).isEqualTo(200);
        String token = JSON.readTree(response.body()).get("access_token").asString();
        return RestClient.builder()
                .baseUrl(keycloak.getAuthServerUrl() + "/admin/realms/" + REALM)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
    }

    // --- F-007 branded login pages ---------------------------------------------------------------

    // F-007 AC-42 / design 3.2 / R5: the realm uses the MySchool login + e-mail theme, the theme is really
    // loaded (our ms- layout markup renders, not Keycloak's silent built-in fallback), and the settings the
    // theme relies on are unchanged
    @Test
    void realm_loginAndEmailThemeMySchool_themeLoadedNotBuiltInFallback() throws Exception {
        JsonNode realm = JSON.readTree(adminClient().get().uri("").retrieve().body(String.class));

        assertThat(realm.get("loginTheme").asString()).isEqualTo("myschool");
        assertThat(realm.get("emailTheme").asString()).isEqualTo("myschool");
        assertThat(realm.get("internationalizationEnabled").asBoolean()).isTrue();
        assertThat(realm.get("supportedLocales").valueStream().map(JsonNode::asString))
                .containsExactlyInAnyOrder("fr", "ar");
        assertThat(realm.get("defaultLocale").asString()).isEqualTo("fr");
        assertThat(realm.get("rememberMe").asBoolean()).isFalse();

        HttpResponse<String> loginPage =
                get(http(), authorizeUrl(randomUrlSafe(48), randomUrlSafe(16), Map.of("ui_locales", "ar")));
        assertThat(loginPage.statusCode()).isEqualTo(200);
        // R5: positive proof that OUR theme rendered (Keycloak's fallback has none of this markup)
        assertThat(loginPage.body())
                .contains("<html lang=\"ar\" dir=\"rtl\">")
                .contains("class=\"ms-shell\"", "<main id=\"ms-main\"", "<h1 id=\"ms-title\"")
                .contains("id=\"kc-form-login\"")
                .containsPattern("<link rel=\"stylesheet\" href=\"[^\"]*/login/myschool/css/myschool\\.css\">");
        assertThat(keycloak.getLogs()).doesNotContain("Failed to find login theme");
    }

    // F-007 design 3.2 (AC-19, AC-21) / 5 item 13: e-mail view-only for users, username hidden from users,
    // names required with length 1..255 and the person-name validator
    @Test
    void realm_userProfile_emailViewOnlyUsernameHiddenNamesMinOne() throws Exception {
        JsonNode profile = JSON.readTree(
                adminClient().get().uri("/users/profile").retrieve().body(String.class));
        Map<String, JsonNode> attributes = new LinkedHashMap<>();
        profile.get("attributes").forEach(a -> attributes.put(a.get("name").asString(), a));

        assertThat(attributes.get("username").get("permissions").toString())
                .isEqualTo("{\"view\":[\"admin\"],\"edit\":[\"admin\"]}");
        assertThat(attributes.get("email").get("permissions").toString())
                .isEqualTo("{\"view\":[\"admin\",\"user\"],\"edit\":[\"admin\"]}");
        for (String name : List.of("firstName", "lastName")) {
            JsonNode attribute = attributes.get(name);
            assertThat(attribute.get("validations").get("length").toString()).isEqualTo("{\"min\":1,\"max\":255}");
            assertThat(attribute.get("validations").has("person-name-prohibited-characters"))
                    .isTrue();
            assertThat(attribute.get("required").get("roles").toString()).isEqualTo("[\"user\"]");
        }
    }

    // F-007 5 item 13 (AC-19): Keycloak accepts the root-attribute permissions: the profile page renders
    // no username field, and the e-mail is shown but not editable
    @Test
    void updateProfileRequiredAction_profilePage_noUsernameAndReadOnlyEmail() throws Exception {
        String email = createUser("fr", List.of("UPDATE_PROFILE"));
        HttpClient browser = http();
        String state = randomUrlSafe(16);
        HttpResponse<String> loginPage =
                get(browser, authorizeUrl(randomUrlSafe(48), state, Map.of("ui_locales", "fr")));

        HttpResponse<String> profile = followKeycloak(browser, submitLogin(browser, loginPage.body(), email, PASSWORD));

        assertThat(profile.statusCode()).isEqualTo(200);
        assertThat(profile.body()).contains("name=\"firstName\"", "name=\"lastName\"");
        assertThat(profile.body()).doesNotContain("name=\"username\"");
        Matcher emailInput = Pattern.compile("<input[^>]*id=\"email\"[^>]*>").matcher(profile.body());
        assertThat(emailInput.find()).as("e-mail shown").isTrue();
        assertThat(emailInput.group()).contains("readonly").doesNotContain("name=\"email\"");
    }

    // F-007 5 item 8 (AC-34): the ID token and the access token carry the user's stored locale (built-in
    // profile scope mapper, no realm mapper needed); ui_locales alone does not change it
    @Test
    void login_teacherAWithUiLocalesFr_idAndAccessTokenCarryStoredLocaleAr() throws Exception {
        JsonNode tokens = login("teacher.a@myschool.local", PASSWORD, Map.of("ui_locales", "fr"), null);

        assertThat(claims(tokens.get("id_token").asString()).get("locale").asString())
                .isEqualTo("ar");
        assertThat(claims(tokens.get("access_token").asString()).get("locale").asString())
                .isEqualTo("ar");
    }

    // F-007 5 item 5b (AC-34): switching language on the login page is stored as the user's locale when
    // sign-in completes, and the ID token of that sign-in carries it
    @Test
    void login_switchToArabicOnLoginPage_storesLocaleAndIdTokenClaim() throws Exception {
        String email = createUser("fr", List.of());

        JsonNode tokens = login(email, PASSWORD, Map.of("ui_locales", "fr"), "ar");

        assertThat(claims(tokens.get("id_token").asString()).get("locale").asString())
                .isEqualTo("ar");
        assertThat(storedLocale(email)).isEqualTo("ar");
    }

    // F-007 5 item 5c (G3), finding: kc_locale on the authorization request (as the BFF sends it with
    // ui_locales) is NOT treated as the user's choice: the stored locale and the claim stay unchanged. Hence
    // the G3 fallback: PUT /me/preferred-locale also writes the Keycloak locale (next test)
    @Test
    void login_kcLocaleOnAuthorizationRequest_storedLocaleAndClaimUnchanged() throws Exception {
        String email = createUser("ar", List.of());

        JsonNode tokens = login(email, PASSWORD, Map.of("ui_locales", "fr", "kc_locale", "fr"), null);

        assertThat(claims(tokens.get("id_token").asString()).get("locale").asString())
                .isEqualTo("ar");
        assertThat(storedLocale(email)).isEqualTo("ar");
    }

    // F-007 G3 fallback: the production adapter writes the Keycloak locale (other attributes kept); the
    // next sign-in's ID token carries it, so the claim only differs from the app preference after a
    // switch on the login page
    @Test
    void setLocale_adapter_storedLocaleChangedOthersKeptAndNextIdTokenClaim() throws Exception {
        String email = createUser("ar", List.of());
        JsonNode before = userByEmail(email);

        new KeycloakUserAdminClient(serviceAccountClient())
                .setLocale(UUID.randomUUID(), before.get("id").asString(), "fr");

        JsonNode after = userByEmail(email);
        assertThat(after.path("attributes").path("locale").get(0).asString()).isEqualTo("fr");
        assertThat(after.get("firstName").asString()).isEqualTo("Test");
        assertThat(after.get("email").asString()).isEqualTo(email);
        assertThat(after.get("enabled").asBoolean()).isTrue();
        JsonNode tokens = login(email, PASSWORD, Map.of("ui_locales", "fr"), null);
        assertThat(claims(tokens.get("id_token").asString()).get("locale").asString())
                .isEqualTo("fr");
    }

    /** A fresh user with {@link #PASSWORD}, stored {@code locale} and {@code requiredActions}; returns the e-mail. */
    private static String createUser(String locale, List<String> requiredActions) throws Exception {
        String email = "f007." + UUID.randomUUID().toString().substring(0, 8) + "@example.tn";
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("username", email);
        user.put("email", email);
        user.put("enabled", true);
        user.put("emailVerified", true);
        user.put("firstName", "Test");
        user.put("lastName", "Utilisateur");
        user.put("attributes", Map.of("locale", List.of(locale)));
        user.put("requiredActions", requiredActions);
        user.put("credentials", List.of(Map.of("type", "password", "value", PASSWORD, "temporary", false)));
        adminClient()
                .post()
                .uri("/users")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(user)
                .retrieve()
                .toBodilessEntity();
        return email;
    }

    private static String storedLocale(String email) throws Exception {
        return userByEmail(email).path("attributes").path("locale").get(0).asString();
    }

    private static JsonNode userByEmail(String email) throws Exception {
        return JSON.readTree(adminClient()
                        .get()
                        .uri("/users?email={e}&exact=true", email)
                        .retrieve()
                        .body(String.class))
                .get(0);
    }

    // --- authorization code + PKCE, like the Next.js BFF -------------------------------------------

    private static JsonNode login(String username) throws Exception {
        return login(username, PASSWORD, Map.of("ui_locales", "fr"), null);
    }

    /**
     * Authorization code + PKCE login with {@code localeParameters} on the authorization request; when
     * {@code switchTo} is set, the login page's language link to it is followed before signing in.
     */
    private static JsonNode login(
            String username, String password, Map<String, String> localeParameters, String switchTo) throws Exception {
        HttpClient browser = http();
        String verifier = randomUrlSafe(48);
        String state = randomUrlSafe(16);

        HttpResponse<String> loginPage = get(browser, authorizeUrl(verifier, state, localeParameters));
        assertThat(loginPage.statusCode()).isEqualTo(200);
        String page = loginPage.body();
        if (switchTo != null) {
            page = switchLanguage(browser, page, switchTo);
        }
        HttpResponse<String> callback = submitLogin(browser, page, username, password);
        assertThat(callback.statusCode())
                .as("login POST should redirect to the callback")
                .isEqualTo(302);
        return exchangeCode(callback.headers().firstValue("Location").orElseThrow(), state, verifier);
    }

    private static String authorizeUrl(String verifier, String state, Map<String, String> extra) throws Exception {
        String challenge = Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(sha256(verifier.getBytes(StandardCharsets.US_ASCII)));
        Map<String, String> parameters = new LinkedHashMap<>();
        parameters.put("client_id", "myschool-web");
        parameters.put("response_type", "code");
        parameters.put("scope", "openid profile email");
        parameters.put("redirect_uri", REDIRECT_URI);
        parameters.put("state", state);
        parameters.put("nonce", randomUrlSafe(16));
        parameters.put("code_challenge", challenge);
        parameters.put("code_challenge_method", "S256");
        parameters.putAll(extra);
        return keycloak.getAuthServerUrl() + "/realms/" + REALM + "/protocol/openid-connect/auth?" + form(parameters);
    }

    private static HttpResponse<String> submitLogin(HttpClient browser, String page, String username, String password)
            throws Exception {
        Matcher action = LOGIN_ACTION.matcher(page);
        assertThat(action.find()).as("login form").isTrue();
        return browser.send(
                HttpRequest.newBuilder(URI.create(action.group(1).replace("&amp;", "&")))
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .POST(HttpRequest.BodyPublishers.ofString(
                                form(Map.of("username", username, "password", password, "credentialId", ""))))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }

    /** Follows the page's language link ({@code kc_locale}) like a click; returns the re-rendered page. */
    private static String switchLanguage(HttpClient browser, String page, String language) throws Exception {
        Matcher link = Pattern.compile("href=\"([^\"]*[?&](?:amp;)?kc_locale=" + language + "[^\"]*)\"")
                .matcher(page);
        assertThat(link.find()).as("language link to " + language).isTrue();
        HttpResponse<String> switched =
                followKeycloak(browser, get(browser, absolute(link.group(1).replace("&amp;", "&"))));
        assertThat(switched.statusCode()).isEqualTo(200);
        assertThat(switched.body()).contains("lang=\"" + language + "\"");
        return switched.body();
    }

    /** Follows redirects that stay inside Keycloak (required actions, re-rendered pages). */
    private static HttpResponse<String> followKeycloak(HttpClient browser, HttpResponse<String> response)
            throws Exception {
        HttpResponse<String> current = response;
        for (int i = 0; i < 10 && current.statusCode() == 302; i++) {
            String location = current.headers().firstValue("Location").orElseThrow();
            if (!location.contains("/realms/")) {
                break;
            }
            current = get(browser, absolute(location));
        }
        return current;
    }

    private static JsonNode exchangeCode(String location, String state, String verifier) throws Exception {
        assertThat(location).startsWith(REDIRECT_URI);
        Map<String, String> query = queryParameters(URI.create(location).getRawQuery());
        assertThat(query).containsEntry("state", state);

        return tokenRequest(Map.of(
                "grant_type",
                "authorization_code",
                "code",
                query.get("code"),
                "redirect_uri",
                REDIRECT_URI,
                "code_verifier",
                verifier,
                "client_id",
                "myschool-web",
                "client_secret",
                WEB_SECRET));
    }

    private static HttpResponse<String> get(HttpClient browser, String url) throws Exception {
        return browser.send(
                HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    private static String absolute(String url) {
        return url.startsWith("/") ? keycloak.getAuthServerUrl().replaceAll("/$", "") + url : url;
    }

    private static String serviceAccountToken() throws Exception {
        return tokenRequest(Map.of(
                        "grant_type", "client_credentials",
                        "client_id", "myschool-backend",
                        "client_secret", BACKEND_SECRET))
                .get("access_token")
                .asString();
    }

    private static JsonNode tokenRequest(Map<String, String> parameters) throws Exception {
        HttpResponse<String> response = postForm(tokenEndpoint(), parameters);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return JSON.readTree(response.body());
    }

    private static String tokenEndpoint() {
        return keycloak.getAuthServerUrl() + "/realms/" + REALM + "/protocol/openid-connect/token";
    }

    private static HttpResponse<String> postForm(String url, Map<String, String> parameters)
            throws IOException, InterruptedException {
        return http().send(
                        HttpRequest.newBuilder(URI.create(url))
                                .header("Content-Type", "application/x-www-form-urlencoded")
                                .POST(HttpRequest.BodyPublishers.ofString(form(parameters)))
                                .build(),
                        HttpResponse.BodyHandlers.ofString());
    }

    private static JsonNode getJson(String url) throws IOException, InterruptedException {
        return JSON.readTree(
                http().send(HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofString())
                        .body());
    }

    private static JsonNode claims(String jwt) {
        return JSON.readTree(Base64.getUrlDecoder().decode(jwt.split("\\.")[1]));
    }

    private static HttpClient http() {
        return HttpClient.newBuilder()
                .cookieHandler(new CookieManager(new LocalhostCookieStore(), CookiePolicy.ACCEPT_ALL))
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    private static String form(Map<String, String> parameters) {
        return new LinkedHashMap<>(parameters)
                .entrySet().stream()
                        .map(e -> URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8) + "="
                                + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
                        .collect(Collectors.joining("&"));
    }

    private static Map<String, String> queryParameters(String rawQuery) {
        Map<String, String> result = new LinkedHashMap<>();
        for (String pair : rawQuery.split("&")) {
            int index = pair.indexOf('=');
            result.put(
                    URLDecoder.decode(pair.substring(0, index), StandardCharsets.UTF_8),
                    URLDecoder.decode(pair.substring(index + 1), StandardCharsets.UTF_8));
        }
        return result;
    }

    private static String randomUrlSafe(int bytes) {
        byte[] random = new byte[bytes];
        new SecureRandom().nextBytes(random);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(random);
    }

    private static byte[] sha256(byte[] input) throws NoSuchAlgorithmException {
        return MessageDigest.getInstance("SHA-256").digest(input);
    }

    /**
     * Keycloak marks its login cookies {@code Secure}. Browsers treat {@code http://localhost} as a
     * secure context and send them; {@code java.net.CookieManager} does not, so the flag is dropped here.
     */
    private static final class LocalhostCookieStore implements CookieStore {

        private final CookieStore delegate = new CookieManager().getCookieStore();

        @Override
        public void add(URI uri, HttpCookie cookie) {
            cookie.setSecure(false);
            delegate.add(uri, cookie);
        }

        @Override
        public List<HttpCookie> get(URI uri) {
            return delegate.get(uri);
        }

        @Override
        public List<HttpCookie> getCookies() {
            return delegate.getCookies();
        }

        @Override
        public List<URI> getURIs() {
            return delegate.getURIs();
        }

        @Override
        public boolean remove(URI uri, HttpCookie cookie) {
            return delegate.remove(uri, cookie);
        }

        @Override
        public boolean removeAll() {
            return delegate.removeAll();
        }
    }
}
