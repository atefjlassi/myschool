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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.web.client.RestClient;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
import org.testcontainers.containers.wait.strategy.Wait;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * F-004 AC-3, AC-14, AC-15, AC-16 against real Keycloak 26.8.2 (committed realm) and Mailpit on one
 * Docker network, with the realm's {@code smtpServer} resolved from the same environment variables as
 * docker compose. Drives Keycloak's HTML flows with a cookie-keeping HTTP client, like a browser:
 *
 * <ul>
 *   <li>invitation account setup: the production adapter creates the user and requests the
 *       execute-actions email; the email (locale, sender) is read from Mailpit; the action link sets
 *       profile and password (policy enforced), marks the email verified and returns to the accept page;
 *   <li>password reset: "forgot password" for a known and an unknown email (neutral answer), reset mail
 *       in the user's locale, new password works.
 * </ul>
 */
class KeycloakInvitationIT {

    private static final String IMAGE = "quay.io/keycloak/keycloak:26.8.2";
    private static final String MAILPIT_IMAGE = "axllent/mailpit:v1.34";
    private static final String REALM = "myschool";
    private static final String WEB_SECRET = "it-web-secret";
    private static final String BACKEND_SECRET = "it-backend-secret";
    private static final String CALLBACK = "http://localhost:3000/auth/callback";
    private static final String MAIL_FROM = "no-reply@myschool.local";
    private static final String NEW_PASSWORD = "Invited-owner-2026!";

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Pattern FORM_ACTION = Pattern.compile("<form[^>]*action=\"([^\"]+)\"");
    private static final Pattern ACTION_LINK =
            Pattern.compile("(https?://[^\\s\"<>]+/login-actions/action-token\\?[^\\s\"<>]+)");
    private static final Pattern RESET_LINK = Pattern.compile("href=\"([^\"]*login-actions/reset-credentials[^\"]*)\"");
    private static final Pattern PROCEED_LINK =
            Pattern.compile("href=\"([^\"]*login-actions/(?:action-token|required-action)[^\"]*)\"");
    private static final Pattern ARABIC = Pattern.compile("\\p{IsArabic}");

    private static Network network;
    private static GenericContainer<?> mailpit;
    private static KeycloakContainer keycloak;

    @BeforeAll
    static void start() {
        network = Network.newNetwork();
        mailpit = new GenericContainer<>(MAILPIT_IMAGE)
                .withNetwork(network)
                .withNetworkAliases("mailpit")
                .withExposedPorts(1025, 8025)
                .waitingFor(Wait.forHttp("/livez").forPort(8025));
        mailpit.start();
        keycloak = new KeycloakContainer(IMAGE)
                .withNetwork(network)
                .withRealmImportFiles("/keycloak/myschool-realm.json", "/keycloak/myschool-users-0.json")
                .withEnv("MYSCHOOL_WEB_CLIENT_SECRET", WEB_SECRET)
                .withEnv("MYSCHOOL_BACKEND_CLIENT_SECRET", BACKEND_SECRET)
                .withEnv("KC_SMTP_HOST", "mailpit")
                .withEnv("KC_SMTP_PORT", "1025")
                .withEnv("KC_SMTP_STARTTLS", "false")
                .withEnv("KC_SMTP_AUTH", "false")
                .withEnv("KC_SMTP_USER", "")
                .withEnv("KC_SMTP_PASSWORD", "")
                .withEnv("MAIL_FROM", MAIL_FROM)
                .withStartupTimeout(Duration.ofMinutes(5));
        keycloak.start();
    }

    @AfterAll
    static void stop() {
        if (keycloak != null) {
            keycloak.stop();
        }
        if (mailpit != null) {
            mailpit.stop();
        }
        if (network != null) {
            network.close();
        }
    }

    @BeforeEach
    void clearMailbox() {
        mailpitApi().delete().uri("/api/v1/messages").retrieve().toBodilessEntity();
    }

    // AC-3 / AC-16 [VERIFY Arabic email messages in 26.8]: new user with locale ar gets an Arabic
    // execute-actions email from "MySchool" <no-reply@...> with an action link; the user has no roles
    @Test
    void executeActionsEmail_newArabicUser_arabicMailFromMySchoolAndNoRoles() throws Exception {
        String email = "owner.ar." + shortId() + "@example.tn";
        KeycloakUserAdminClient adapter = adapter();

        String id = adapter.createUser(email, "ar");
        adapter.executeActionsEmail(
                id,
                List.of(KeycloakUserAdminClient.UPDATE_PROFILE, KeycloakUserAdminClient.UPDATE_PASSWORD),
                "myschool-invitations",
                acceptUrl("ar"),
                86400);

        JsonNode mail = waitForMail(email);
        assertThat(mail.get("From").get("Address").asString()).isEqualTo(MAIL_FROM);
        assertThat(mail.get("From").get("Name").asString()).isEqualTo("MySchool");
        assertThat(mail.get("Subject").asString()).containsPattern(ARABIC);
        assertThat(mailText(mail)).containsPattern(ARABIC).containsPattern(ACTION_LINK);
        assertThat(adapter.findUserIdByEmail(email)).contains(id);

        JsonNode realmRoles = JSON.readTree(serviceAccount()
                .get()
                .uri("/users/{id}/role-mappings/realm", id)
                .retrieve()
                .body(String.class));
        assertThat(realmRoles.findValuesAsString("name")).containsExactly("default-roles-myschool");
        JsonNode user = JSON.readTree(
                serviceAccount().get().uri("/users/{id}", id).retrieve().body(String.class));
        // design 6.4 fallback: created verified (see actionLink_... for why), never with credentials
        assertThat(user.get("emailVerified").asBoolean()).isTrue();
        assertThat(user.path("attributes").path("locale").get(0).asString()).isEqualTo("ar");
        JsonNode credentials = JSON.readTree(serviceAccount()
                .get()
                .uri("/users/{id}/credentials", id)
                .retrieve()
                .body(String.class));
        assertThat(credentials.size()).isZero();
    }

    // AC-3 / AC-15 [VERIFY emailVerified after the action link] [VERIFY SSO session after actions]:
    // profile + password on Keycloak's pages, policy enforced with Keycloak's message, back to the accept
    // page; then the invitee logs in with the new password (normal login) and the token says
    // email_verified. Finding (Keycloak 26.8.2): using the execute-actions link does NOT set
    // emailVerified (checked with a user created unverified), hence the design 6.4 fallback in
    // KeycloakUserAdminClient.newUserRepresentation.
    @Test
    void actionLink_profileAndPassword_policyEnforcedEmailVerifiedRedirectsToAccept() throws Exception {
        String email = "owner.fr." + shortId() + "@example.tn";
        KeycloakUserAdminClient adapter = adapter();
        String unverified = "unverified." + shortId() + "@example.tn";
        String unverifiedId = createUnverifiedUser(unverified);
        String id = adapter.createUser(email, "fr");
        String accept = acceptUrl("fr");
        adapter.executeActionsEmail(
                id,
                List.of(KeycloakUserAdminClient.UPDATE_PROFILE, KeycloakUserAdminClient.UPDATE_PASSWORD),
                "myschool-invitations",
                accept,
                86400);
        Matcher link = ACTION_LINK.matcher(mailText(waitForMail(email)));
        assertThat(link.find()).isTrue();

        Browser browser = new Browser();
        Page page = browser.open(link.group(1).replace("&amp;", "&"));
        page = browser.proceedUntilForm(page);
        assertThat(page.body()).contains("firstName");
        page = browser.submit(page, Map.of("email", email, "firstName", "Amel", "lastName", "Ben Salah"));
        page = browser.proceedUntilForm(page);
        assertThat(page.body()).contains("password-new");

        Page rejected = browser.submit(page, Map.of("password-new", "court", "password-confirm", "court"));
        assertThat(rejected.status()).isEqualTo(200);
        assertThat(rejected.body()).contains("password-new").containsIgnoringCase("10");

        Page done = browser.submit(rejected, Map.of("password-new", NEW_PASSWORD, "password-confirm", NEW_PASSWORD));
        String target = browser.finalTarget(done);
        assertThat(target).startsWith(accept);

        JsonNode user = JSON.readTree(
                serviceAccount().get().uri("/users/{id}", id).retrieve().body(String.class));
        assertThat(user.get("emailVerified").asBoolean()).isTrue();
        assertThat(user.get("firstName").asString()).isEqualTo("Amel");
        assertThat(emailVerifiedAfterActionLink(unverifiedId, unverified)).isFalse();
        // design 6.4 [VERIFY]: no SSO session after the actions (the accept page triggers a normal login)
        assertThat(browser.authorizeWithoutLogin())
                .as("SSO session after execute-actions")
                .isFalse();

        JsonNode access = claims(
                new Browser().login(email, NEW_PASSWORD).get("access_token").asString());
        assertThat(access.get("email").asString()).isEqualTo(email);
        assertThat(access.get("email_verified").asBoolean()).isTrue();
        assertThat(access.path("realm_access").toString()).doesNotContain("PLATFORM_ADMIN");
    }

    // AC-14 / AC-16: forgot password for a known user: neutral page, reset mail in the user's locale
    // (teacher.a: ar) from MySchool, valid 30 minutes; the new password works. Unknown email: same
    // page, no mail (no account enumeration)
    @Test
    void resetPassword_knownAndUnknownEmail_neutralPage_mailOnlyForKnownInLocale() throws Exception {
        String known = "teacher.a@myschool.local";
        String unknown = "nobody." + shortId() + "@example.tn";

        Page knownPage = new Browser().requestReset(known);
        Page unknownPage = new Browser().requestReset(unknown);

        assertThat(visibleText(unknownPage.body())).isEqualTo(visibleText(knownPage.body()));
        JsonNode mail = waitForMail(known);
        assertThat(mail.get("From").get("Name").asString()).isEqualTo("MySchool");
        assertThat(mail.get("From").get("Address").asString()).isEqualTo(MAIL_FROM);
        assertThat(mail.get("Subject").asString()).containsPattern(ARABIC);
        String text = mailText(mail);
        assertThat(text).contains("30");
        Thread.sleep(2000);
        assertThat(search(unknown).get("messages").size()).isZero();

        Matcher link = ACTION_LINK.matcher(text);
        assertThat(link.find()).isTrue();
        Browser browser = new Browser();
        Page page = browser.proceedUntilForm(browser.open(link.group(1).replace("&amp;", "&")));
        assertThat(page.body()).contains("password-new");
        browser.submit(page, Map.of("password-new", "Teacher-new-2026!", "password-confirm", "Teacher-new-2026!"));

        assertThat(new Browser().login(known, "Teacher-new-2026!").has("access_token"))
                .isTrue();
    }

    // ----------------------------------------------------------------------------------- helpers

    /** A user created like the original design (emailVerified false), to pin Keycloak's behaviour. */
    private static String createUnverifiedUser(String email) throws Exception {
        serviceAccount()
                .post()
                .uri("/users")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(Map.of(
                        "username",
                        email,
                        "email",
                        email,
                        "enabled",
                        true,
                        "emailVerified",
                        false,
                        "attributes",
                        Map.of("locale", List.of("fr"))))
                .retrieve()
                .toBodilessEntity();
        return adapter().findUserIdByEmail(email).orElseThrow();
    }

    /** Completes the execute-actions link for {@code userId} and returns its emailVerified flag. */
    private static boolean emailVerifiedAfterActionLink(String userId, String email) throws Exception {
        adapter()
                .executeActionsEmail(
                        userId,
                        List.of(KeycloakUserAdminClient.UPDATE_PROFILE, KeycloakUserAdminClient.UPDATE_PASSWORD),
                        "myschool-invitations",
                        acceptUrl("fr"),
                        86400);
        Matcher link = ACTION_LINK.matcher(mailText(waitForMail(email)));
        assertThat(link.find()).isTrue();
        Browser browser = new Browser();
        Page page = browser.proceedUntilForm(browser.open(link.group(1).replace("&amp;", "&")));
        page = browser.submit(page, Map.of("email", email, "firstName", "Test", "lastName", "Unverified"));
        page = browser.proceedUntilForm(page);
        browser.finalTarget(
                browser.submit(page, Map.of("password-new", NEW_PASSWORD, "password-confirm", NEW_PASSWORD)));
        return JSON.readTree(serviceAccount()
                        .get()
                        .uri("/users/{id}", userId)
                        .retrieve()
                        .body(String.class))
                .get("emailVerified")
                .asBoolean();
    }

    private static String acceptUrl(String language) {
        return "http://localhost:3000/" + language + "/invitations/" + randomUrlSafe(32) + "/accept";
    }

    private static KeycloakUserAdminClient adapter() throws Exception {
        return new KeycloakUserAdminClient(serviceAccount());
    }

    private static RestClient serviceAccount() throws Exception {
        HttpResponse<String> response = postForm(
                tokenEndpoint(),
                Map.of(
                        "grant_type", "client_credentials",
                        "client_id", "myschool-backend",
                        "client_secret", BACKEND_SECRET));
        String token = JSON.readTree(response.body()).get("access_token").asString();
        return RestClient.builder()
                .baseUrl(keycloak.getAuthServerUrl() + "/admin/realms/" + REALM)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
    }

    private static RestClient mailpitApi() {
        return RestClient.create("http://" + mailpit.getHost() + ":" + mailpit.getMappedPort(8025));
    }

    private static JsonNode search(String to) {
        return JSON.readTree(mailpitApi()
                .get()
                .uri("/api/v1/search?query={q}", "to:\"" + to + "\"")
                .retrieve()
                .body(String.class));
    }

    /** First message to {@code to}, waiting up to 15 s. */
    private static JsonNode waitForMail(String to) throws InterruptedException {
        for (int i = 0; i < 30; i++) {
            JsonNode messages = search(to).get("messages");
            if (messages != null && !messages.isEmpty()) {
                return messages.get(0);
            }
            Thread.sleep(500);
        }
        throw new AssertionError("no mail received");
    }

    private static String mailText(JsonNode summary) {
        JsonNode message = JSON.readTree(mailpitApi()
                .get()
                .uri("/api/v1/message/{id}", summary.get("ID").asString())
                .retrieve()
                .body(String.class));
        return message.get("Text").asString() + "\n" + message.get("HTML").asString();
    }

    /** Text a user sees; per-session URLs (tab ids, execution ids) are dropped. */
    private static String visibleText(String html) {
        return html.replaceAll("(?is)<script[^>]*>.*?</script>", "")
                .replaceAll("history\\.replaceState\\([^)]*\\);?", "")
                .replaceAll("https?://\\S+", "")
                .replaceAll("(?s)<style.*?</style>", "")
                .replaceAll("(?s)<[^>]+>", " ")
                .replaceAll("\\s+", " ")
                .strip();
    }

    private static String tokenEndpoint() {
        return keycloak.getAuthServerUrl() + "/realms/" + REALM + "/protocol/openid-connect/token";
    }

    private static HttpResponse<String> postForm(String url, Map<String, String> parameters)
            throws IOException, InterruptedException {
        return HttpClient.newHttpClient()
                .send(
                        HttpRequest.newBuilder(URI.create(url))
                                .header("Content-Type", "application/x-www-form-urlencoded")
                                .POST(HttpRequest.BodyPublishers.ofString(form(parameters)))
                                .build(),
                        HttpResponse.BodyHandlers.ofString());
    }

    private static String form(Map<String, String> parameters) {
        return parameters.entrySet().stream()
                .map(e -> URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8) + "="
                        + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
                .collect(Collectors.joining("&"));
    }

    private static JsonNode claims(String jwt) {
        return JSON.readTree(Base64.getUrlDecoder().decode(jwt.split("\\.")[1]));
    }

    private static String shortId() {
        return UUID.randomUUID().toString().substring(0, 8);
    }

    private static String randomUrlSafe(int bytes) {
        byte[] random = new byte[bytes];
        new SecureRandom().nextBytes(random);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(random);
    }

    private record Page(int status, String url, String location, String body) {}

    /** A cookie-keeping, non-redirect-following HTTP client acting like the user's browser. */
    private static final class Browser {

        private final CookieManager cookies = new CookieManager(new LocalhostCookieStore(), CookiePolicy.ACCEPT_ALL);
        private final HttpClient http = HttpClient.newBuilder()
                .cookieHandler(cookies)
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        Page open(String url) throws Exception {
            HttpResponse<String> response = http.send(
                    HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofString());
            return page(url, response);
        }

        /** Follows Keycloak redirects and "proceed" info links until a page with a form. */
        Page proceedUntilForm(Page page) throws Exception {
            Page current = page;
            for (int i = 0; i < 10; i++) {
                if (current.location() != null && current.location().contains("/realms/")) {
                    current = open(current.location());
                } else if (current.status() == 200
                        && FORM_ACTION.matcher(current.body()).find()) {
                    return current;
                } else {
                    Matcher proceed = PROCEED_LINK.matcher(current.body());
                    if (!proceed.find()) {
                        return current;
                    }
                    current = open(proceed.group(1).replace("&amp;", "&"));
                }
            }
            return current;
        }

        Page submit(Page page, Map<String, String> fields) throws Exception {
            Matcher action = FORM_ACTION.matcher(page.body());
            assertThat(action.find()).as("form on " + page.url()).isTrue();
            String url = action.group(1).replace("&amp;", "&");
            HttpResponse<String> response = http.send(
                    HttpRequest.newBuilder(URI.create(url))
                            .header("Content-Type", "application/x-www-form-urlencoded")
                            .POST(HttpRequest.BodyPublishers.ofString(form(fields)))
                            .build(),
                    HttpResponse.BodyHandlers.ofString());
            Page next = page(url, response);
            return next.status() == 302 && next.location().contains("/realms/") ? proceedUntilForm(next) : next;
        }

        /** The application URL Keycloak sends the user back to (redirect or "back to application" link). */
        String finalTarget(Page page) throws Exception {
            Page current = page;
            for (int i = 0; i < 10; i++) {
                if (current.location() != null) {
                    if (current.location().startsWith("http://localhost:3000/")) {
                        return current.location();
                    }
                    current = open(current.location());
                    continue;
                }
                Matcher back = Pattern.compile("href=\"(http://localhost:3000/[^\"]+)\"")
                        .matcher(current.body());
                if (back.find()) {
                    return back.group(1).replace("&amp;", "&");
                }
                Matcher proceed = PROCEED_LINK.matcher(current.body());
                if (!proceed.find()) {
                    break;
                }
                current = open(proceed.group(1).replace("&amp;", "&"));
            }
            throw new AssertionError("no redirect to the application; last page " + current.status());
        }

        /** True when the authorize endpoint answers with a code at once (an SSO session exists). */
        boolean authorizeWithoutLogin() throws Exception {
            Page page = open(authorizeUrl(challenge(randomUrlSafe(48)), "fr"));
            return page.status() == 302
                    && page.location() != null
                    && page.location().startsWith(CALLBACK);
        }

        /** "Forgot password?" from the login page; returns the page shown after submitting the email. */
        Page requestReset(String username) throws Exception {
            Page login = open(authorizeUrl(challenge(randomUrlSafe(48)), "fr"));
            Matcher reset = RESET_LINK.matcher(login.body());
            assertThat(reset.find()).as("forgot password link").isTrue();
            Page form = open(absolute(reset.group(1).replace("&amp;", "&")));
            Page sent = submit(form, Map.of("username", username));
            return sent.location() != null ? open(absolute(sent.location())) : sent;
        }

        /** Authorization code + PKCE login (myschool-web, like the BFF); returns the token response. */
        JsonNode login(String username, String password) throws Exception {
            String verifier = randomUrlSafe(48);
            Page loginPage = open(authorizeUrl(challenge(verifier), "fr"));
            Page callback = submit(loginPage, Map.of("username", username, "password", password, "credentialId", ""));
            String location = callback.location();
            assertThat(location).as("login redirect").startsWith(CALLBACK);
            String code = query(URI.create(location).getRawQuery()).get("code");
            HttpResponse<String> response = postForm(
                    tokenEndpoint(),
                    Map.of(
                            "grant_type", "authorization_code",
                            "code", code,
                            "redirect_uri", CALLBACK,
                            "code_verifier", verifier,
                            "client_id", "myschool-web",
                            "client_secret", WEB_SECRET));
            assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
            return JSON.readTree(response.body());
        }

        private static Page page(String url, HttpResponse<String> response) {
            return new Page(
                    response.statusCode(),
                    url,
                    response.headers()
                            .firstValue("Location")
                            .map(Browser::absolute)
                            .orElse(null),
                    response.body());
        }

        private static String absolute(String url) {
            return url.startsWith("/") ? keycloak.getAuthServerUrl().replaceAll("/$", "") + url : url;
        }

        private static String authorizeUrl(String challenge, String locale) {
            Map<String, String> parameters = new LinkedHashMap<>();
            parameters.put("client_id", "myschool-web");
            parameters.put("response_type", "code");
            parameters.put("scope", "openid profile email");
            parameters.put("redirect_uri", CALLBACK);
            parameters.put("state", randomUrlSafe(16));
            parameters.put("nonce", randomUrlSafe(16));
            parameters.put("code_challenge", challenge);
            parameters.put("code_challenge_method", "S256");
            parameters.put("ui_locales", locale);
            return keycloak.getAuthServerUrl() + "/realms/" + REALM + "/protocol/openid-connect/auth?"
                    + form(parameters);
        }

        private static String challenge(String verifier) throws Exception {
            return Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(
                            MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        }

        private static Map<String, String> query(String rawQuery) {
            Map<String, String> result = new LinkedHashMap<>();
            for (String pair : rawQuery.split("&")) {
                int index = pair.indexOf('=');
                result.put(
                        URLDecoder.decode(pair.substring(0, index), StandardCharsets.UTF_8),
                        URLDecoder.decode(pair.substring(index + 1), StandardCharsets.UTF_8));
            }
            return result;
        }
    }

    /** Keycloak marks its cookies {@code Secure}; browsers send them to http://localhost, CookieManager does not. */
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
