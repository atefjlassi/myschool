package com.myschool.identity.internal.keycloak;

import static com.myschool.identity.internal.keycloak.KeycloakBrowser.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.keycloak.KeycloakBrowser.Page;
import dasniko.testcontainers.keycloak.KeycloakContainer;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipFile;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
import org.testcontainers.utility.MountableFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * F-007 CP0 spike (design 5): pins the Keycloak 26.8.2 behaviours the {@code myschool} theme relies on.
 * Keycloak's own {@code base} pages render inside a test-only layout ({@code keycloak-spike/myschool-spike})
 * that dumps the page model; message texts are mapped back to their keys through Keycloak's French bundle.
 * Items 5b, 5c, 8 and 13 live in {@link KeycloakRealmIT}. CP5 moves these checks into {@code KeycloakThemeIT}.
 */
class KeycloakBehaviourIT {

    private static final String PASSWORD = "Spike-pass-2026!";
    private static final String WRONG = "Wrong-pass-2026!";
    private static final String THEMES_JAR = "/opt/keycloak/lib/lib/main/org.keycloak.keycloak-themes-26.8.2.jar";
    private static final Pattern ACTION_LINK =
            Pattern.compile("(https?://[^\\s\"<>]+/login-actions/action-token\\?[^\\s\"<>]+)");
    private static final Pattern ARABIC = Pattern.compile("\\p{IsArabic}");
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static final Map<String, String> FINDINGS = new TreeMap<>();

    private static Network network;
    private static GenericContainer<?> mailpit;
    private static KeycloakContainer keycloak;
    /** French base login bundle: key -> pattern matching the formatted text. */
    private static final Map<String, Pattern> MESSAGES = new LinkedHashMap<>();

    @BeforeAll
    static void start() throws Exception {
        network = Network.newNetwork();
        mailpit = MySchoolKeycloak.mailpit(network);
        mailpit.start();
        keycloak = MySchoolKeycloak.create(network)
                .withCopyToContainer(
                        MountableFile.forClasspathResource("keycloak-spike/myschool-spike"),
                        "/opt/keycloak/themes/myschool-spike")
                // design 3.1 [VERIFY, low]: compose mounts docker/keycloak (now with themes/) as the import dir
                .withCopyToContainer(
                        MountableFile.forClasspathResource(MySchoolKeycloak.THEME_RESOURCE),
                        "/opt/keycloak/data/import/themes/myschool");
        keycloak.start();
        admin().put()
                .uri("")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("loginTheme", "myschool-spike"))
                .retrieve()
                .toBodilessEntity();
        loadMessages();
    }

    @AfterAll
    static void stop() {
        FINDINGS.forEach((key, value) -> System.out.println("F007-FINDING " + key + " => " + value));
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

    // design 3.1 [VERIFY, low]: a themes/ sub-folder in the import directory is ignored by --import-realm
    @Test
    void importDirectory_withThemesSubfolder_realmAndUsersImported() throws Exception {
        assertThat(userId("teacher.a@myschool.local")).isNotNull();
        record("3.1 import dir with themes/", "realm + users imported, startup OK");
    }

    // design 5 item 1 (AC-10): quick-login check locks after 2 fast failures; key for the correct password
    @Test
    void lockout_twoFastFailures_correctPasswordShowsKey() throws Exception {
        String email = createUser("fr", true);
        KeycloakBrowser browser = browser();
        Page login = browser.openLogin(Map.of("ui_locales", "fr"));

        Page fail1 = browser.submit(login, credentials(email, WRONG));
        Page fail2 = browser.submit(fail1, credentials(email, WRONG));
        Thread.sleep(500);
        Page lockedRight = browser.submit(fail2, credentials(email, PASSWORD));
        Page lockedWrong = browser.submit(lockedRight, credentials(email, WRONG));
        Page unknown = loginAttempt(credentials("nobody." + shortId() + "@example.tn", WRONG));
        JsonNode status = JSON.readTree(admin().get()
                .uri("/attack-detection/brute-force/users/{id}", userId(email))
                .retrieve()
                .body(String.class));

        record("1 wrong password", describe(fail1));
        record("1 locked + correct password", describe(lockedRight));
        record("1 locked + wrong password", describe(lockedWrong));
        record("1 unknown e-mail", describe(unknown));
        record("1 brute-force status", status.toString());
        // finding: own key, shown for the right AND the wrong password while locked, on field username
        // (a plain wrong password reports field password): the theme must render one identical alert
        assertThat(status.get("disabled").asBoolean()).isTrue();
        assertThat(describe(fail1)).contains("message[error]=[invalidUserMessage] field[password]=");
        assertThat(describe(unknown)).contains("message[error]=[invalidUserMessage] field[username]=");
        assertThat(describe(lockedRight))
                .contains("message[error]=[accountTemporarilyDisabledMessage] field[username]=");
        assertThat(describe(lockedWrong))
                .contains("message[error]=[accountTemporarilyDisabledMessage] field[username]=");
    }

    // IMP-004: five wrong passwords typed at the speed of a person lock the account, four do not
    @Test
    void lockout_fifthSlowFailure_locks() throws Exception {
        String email = createUser("fr", true);
        KeycloakBrowser browser = browser();
        Page page = browser.openLogin(Map.of("ui_locales", "fr"));
        for (int i = 1; i <= 5; i++) {
            // more than the 1 s of the quick-login check, which locks after two
            Thread.sleep(1_300);
            page = browser.submit(page, credentials(email, WRONG));
            Thread.sleep(300);
            assertThat(isLocked(email)).as("after failure %d", i).isEqualTo(i == 5);
        }

        assertThat(describe(browser.submit(page, credentials(email, PASSWORD))))
                .contains("message[error]=[accountTemporarilyDisabledMessage]");
    }

    private static boolean isLocked(String email) throws Exception {
        return JSON.readTree(admin().get()
                        .uri("/attack-detection/brute-force/users/{id}", userId(email))
                        .retrieve()
                        .body(String.class))
                .get("disabled")
                .asBoolean();
    }

    // design 5 item 2 (AC-11): disabled account, wrong then correct password
    @Test
    void disabledAccount_wrongThenCorrectPassword_keys() throws Exception {
        String email = createUser("fr", true);
        Map<String, Object> disabled = JSON.convertValue(user(email), Map.class);
        disabled.put("enabled", false);
        admin().put()
                .uri("/users/{id}", userId(email))
                .contentType(MediaType.APPLICATION_JSON)
                .body(disabled)
                .retrieve()
                .toBodilessEntity();

        Page wrong = loginAttempt(credentials(email, WRONG));
        Page right = loginAttempt(credentials(email, PASSWORD));

        record("2 disabled + wrong password", describe(wrong));
        record("2 disabled + correct password", describe(right));
        // finding: accountDisabledMessage only after the correct password (AC-11 main case, no fallback)
        assertThat(describe(wrong)).contains("message[error]=[invalidUserMessage]");
        assertThat(describe(right)).contains("message[error]=[accountDisabledMessage] field[global]=");
    }

    // design 5 items 3, 4, 9, 12 (AC-18..AC-27): the invitation flow, page by page
    @Test
    void executeActionsLink_profileAndPassword_pagesKeysAndModel() throws Exception {
        String email = createUser("fr", false);
        String accept = "http://localhost:3000/fr/invitations/" + KeycloakBrowser.randomUrlSafe(32) + "/accept";
        adapter()
                .executeActionsEmail(
                        userId(email),
                        List.of(KeycloakUserAdminClient.UPDATE_PROFILE, KeycloakUserAdminClient.UPDATE_PASSWORD),
                        "myschool-invitations",
                        accept,
                        86400);
        KeycloakBrowser browser = browser();

        Page intro = browser.follow(browser.open(actionLink(email)));
        record("3 intro (both actions)", describe(intro));
        record("3 intro model", intro.spike("model"));
        // finding: an intro page exists: info.ftl with requiredActions and actionUri (AC-18 main case)
        assertThat(describe(intro))
                .contains("page=info message[success]=[confirmExecutionOfActions]")
                .contains("required-actions=UPDATE_PROFILE,UPDATE_PASSWORD action-uri=");

        Page profile = browser.proceedUntilForm(intro);
        record("4 profile page", describe(profile));
        record("4 profile model", profile.spike("model"));
        record("13 profile has username input", String.valueOf(profile.body().contains("name=\"username\"")));
        record("13 profile email input", firstMatch(profile.body(), "<input[^>]*name=\"email\"[^>]*>"));
        record("profile hidden locale input", firstMatch(profile.body(), "<input[^>]*name=\"locale\"[^>]*>"));
        // finding: UPDATE_PROFILE renders login-update-profile.ftl (no update-user-profile.ftl in 26.8)
        assertThat(describe(profile)).contains("page=login-update-profile message[warning]=[updateProfileMessage]");
        assertThat(profile.body()).doesNotContain("name=\"username\"");

        Page empty = browser.submit(profile, Map.of("firstName", "", "lastName", ""));
        record("4 profile empty names", describe(empty));
        Page tooLong = browser.submit(empty, Map.of("firstName", "A".repeat(256), "lastName", "Ben Salah"));
        record("4 profile 256 chars", describe(tooLong));
        Page forbidden = browser.submit(tooLong, Map.of("firstName", "Amel$", "lastName", "Ben<Salah>"));
        record("4 profile forbidden chars", describe(forbidden));
        // finding: generic user-profile keys, not missingFirstNameMessage/missingLastNameMessage
        assertThat(describe(empty))
                .contains("field[firstName]=[error-user-attribute-required]")
                .contains("field[lastName]=[error-user-attribute-required]");
        assertThat(describe(tooLong)).contains("field[firstName]=[error-invalid-length]");
        assertThat(describe(forbidden))
                .contains("field[firstName]=[error-person-name-invalid-character]")
                .contains("field[lastName]=[error-person-name-invalid-character]");
        Page tampered = browser.submit(
                forbidden,
                Map.of("email", "other." + shortId() + "@example.tn", "firstName", "Amel", "lastName", "Ben Salah"));
        JsonNode user = user(email);
        record("12 tampered e-mail page", describe(tampered));
        record(
                "12 stored e-mail after tampering",
                user.get("email").asString().equals(email) ? "unchanged" : "CHANGED");
        // finding (AC-21): rejected with error-user-attribute-read-only on field email, e-mail unchanged
        assertThat(user.get("email").asString()).isEqualTo(email);
        assertThat(describe(tampered)).contains("field[email]=[error-user-attribute-read-only]");

        Page password = tampered.body().contains("password-new")
                ? tampered
                : browser.proceedUntilForm(
                        browser.submit(tampered, Map.of("firstName", "Amel", "lastName", "Ben Salah")));
        record("4/9 password page", describe(password));
        record("9 password model", password.spike("model"));
        record("9 password policies", String.valueOf(password.spike("policies")));
        record("password page hidden username", firstMatch(password.body(), "<input[^>]*name=\"username\"[^>]*>"));
        record("password page logout-sessions", firstMatch(password.body(), "<input[^>]*logout-sessions[^>]*>"));
        // finding (design 1.6): the page model carries the realm policy (PasswordPoliciesBean)
        assertThat(describe(password)).contains("page=login-update-password message[warning]=[resetPasswordMessage]");
        assertThat(password.spike("policies"))
                .isEqualTo("length=10;maxLength=128;passwordHistory=3;notUsername=true;notEmail=true");
        Page shortPassword = browser.submit(password, Map.of("password-new", "court", "password-confirm", "court"));
        record("24 too short", describe(shortPassword));
        Page mismatch = browser.submit(
                shortPassword, Map.of("password-new", "Long-enough-2026!", "password-confirm", "Other-pass-2026!"));
        record("24 mismatch", describe(mismatch));
        Page emptyPassword = browser.submit(mismatch, Map.of("password-new", "", "password-confirm", ""));
        record("24 empty", describe(emptyPassword));
        Page notEmail = browser.submit(emptyPassword, Map.of("password-new", email, "password-confirm", email));
        record("24 equals e-mail", describe(notEmail));
        Page done = browser.submit(notEmail, Map.of("password-new", PASSWORD, "password-confirm", PASSWORD));
        record("27 after password (invitation)", describe(done));
        // finding: policy errors are global messages (no password-new field error); empty -> field password,
        // mismatch -> field password-confirm; e-mail as password -> notUsername (username = e-mail)
        assertThat(describe(shortPassword)).contains("message[error]=[invalidPasswordMinLengthMessage] field[global]=");
        assertThat(describe(mismatch)).contains("message[error]=[notMatchPasswordMessage] field[password-confirm]=");
        assertThat(describe(emptyPassword)).contains("message[error]=[missingPasswordMessage] field[password]=");
        assertThat(describe(notEmail)).contains("message[error]=[invalidPasswordNotUsernameMessage] field[global]=");
        // finding (AC-27): "account ready" is info.ftl, accountUpdatedMessage, pageRedirectUri = accept page
        assertThat(describe(done))
                .contains("page=info message[success]=[accountUpdatedMessage] page-redirect=" + accept)
                .contains("message-header=accountUpdatedTitle");
    }

    // design 5 item 3 (AC-18): password-only execute-actions link
    @Test
    void executeActionsLink_passwordOnly_intro() throws Exception {
        String email = createUser("fr", true);
        adapter()
                .executeActionsEmail(
                        userId(email),
                        List.of(KeycloakUserAdminClient.UPDATE_PASSWORD),
                        "myschool-invitations",
                        "http://localhost:3000/fr/invitations/" + KeycloakBrowser.randomUrlSafe(32) + "/accept",
                        86400);
        KeycloakBrowser browser = browser();
        Page intro = browser.follow(browser.open(actionLink(email)));
        record("3 intro (password only)", describe(intro));
        assertThat(describe(intro)).contains("required-actions=UPDATE_PASSWORD action-uri=");
    }

    // design 5 item 5a (AC-33): e-mail language of a reset requested from a page in another language
    @Test
    void resetEmail_pageLanguageDiffersFromStoredLocale_language() throws Exception {
        String storedAr = createUser("ar", true);
        String storedFr = createUser("fr", true);
        String storedFrSwitched = createUser("fr", true);

        requestReset(storedAr, Map.of("ui_locales", "fr"), null);
        requestReset(storedFr, Map.of("ui_locales", "ar"), null);
        String sentKnown = describe(requestReset(createUser("fr", true), Map.of("ui_locales", "fr"), null));
        String sentUnknown =
                describe(requestReset("nobody." + shortId() + "@example.tn", Map.of("ui_locales", "fr"), null));
        record("17 after forgot submit (known)", sentKnown);
        record("17 after forgot submit (unknown)", sentUnknown);
        // finding (AC-17): known and unknown both return to the login page with emailSentMessage
        assertThat(sentKnown).isEqualTo(sentUnknown).contains("page=login message[success]=[emailSentMessage]");
        requestReset(storedFrSwitched, Map.of("ui_locales", "fr"), "ar");
        String storedFrKcLocale = createUser("fr", true);
        requestReset(storedFrKcLocale, Map.of("ui_locales", "ar", "kc_locale", "ar"), null);

        record("5a stored ar, page fr (ui_locales)", mailLanguage(storedAr));
        record("5a stored fr, page ar (ui_locales)", mailLanguage(storedFr));
        record("5a stored fr, switched to ar on the forgot page", mailLanguage(storedFrSwitched));
        record("5a stored fr, kc_locale=ar on authorize", mailLanguage(storedFrKcLocale));
        record("5a stored locale after switched reset request", storedLocale(storedFrSwitched));
        // finding (AC-33): a language chosen on the page (kc_locale link) wins, else the stored locale;
        // ui_locales and kc_locale on the authorization request do not count; the request stores nothing
        assertThat(mailLanguage(storedAr)).startsWith("ar");
        assertThat(mailLanguage(storedFr)).startsWith("fr");
        assertThat(mailLanguage(storedFrSwitched)).startsWith("ar");
        assertThat(mailLanguage(storedFrKcLocale)).startsWith("fr");
        assertThat(storedLocale(storedFrSwitched)).isEqualTo("[\"fr\"]");
    }

    // design 5 item 6b (AC-15): the forgot-password form after a failed login
    @Test
    void forgotPassword_afterFailedLogin_attemptedUsername() throws Exception {
        String unknown = "x." + shortId() + "@y.tn";
        KeycloakBrowser browser = browser();
        Page failed = browser.submit(browser.openLogin(Map.of("ui_locales", "fr")), credentials(unknown, WRONG));
        Page forgot = browser.forgotPassword(failed);

        record("6b attempted username on forgot page", String.valueOf(forgot.spike("attempted")));
        record("6b forgot username input", firstMatch(forgot.body(), "<input[^>]*id=\"username\"[^>]*>"));
        Page fresh = browser().openLogin(Map.of("ui_locales", "ar"));
        record("6a locale.rtl (ar)", fresh.spike("locale"));
        record("login model", fresh.spike("model"));
        assertThat(forgot.spike("attempted")).isEqualTo(unknown);
        assertThat(firstMatch(forgot.body(), "<input[^>]*id=\"username\"[^>]*>"))
                .contains("value=\"" + unknown + "\"");
        assertThat(fresh.spike("locale")).isEqualTo("ar|rtl=true");
    }

    // design 5 item 7 (AC-30): what error.ftl gets for an invalid action token
    @Test
    void errorPage_invalidActionToken_model() throws Exception {
        KeycloakBrowser browser = browser();
        Page error = browser.follow(browser.open(keycloak.getAuthServerUrl() + "/realms/" + MySchoolKeycloak.REALM
                + "/login-actions/action-token?key=bogus&client_id=myschool-web"));

        record("7 error page", describe(error));
        record("7 error model", error.spike("model"));
        record("7 traceId", String.valueOf(error.spike("trace")));
        // finding: HTTP 400, invalidCodeMessage, no traceId in the model (the "Référence" line is dropped)
        assertThat(describe(error)).contains("HTTP 400 page=error message[error]=[invalidCodeMessage]");
        assertThat(error.spike("trace")).isNull();
    }

    // design 5 item 10 (AC-12): empty username / empty password on the login form
    @Test
    void login_emptyFields_keys() throws Exception {
        String email = createUser("fr", true);
        Page emptyUsername = loginAttempt(credentials("", PASSWORD));
        Page emptyPassword = loginAttempt(credentials(email, ""));

        record("10 empty username", describe(emptyUsername));
        record("10 empty password", describe(emptyPassword));
        // finding: no missing* keys: an empty field is the AC-9 invalid-credentials error (spec S3 fallback)
        assertThat(describe(emptyUsername)).contains("message[error]=[invalidUserMessage] field[username]=");
        assertThat(describe(emptyPassword)).contains("message[error]=[invalidUserMessage] field[password]=");
    }

    // design 4 (G3, CP4 input): language of a new login page in a browser that switched to Arabic before
    @Test
    void loginPage_afterSwitchInSameBrowser_languagePrecedence() throws Exception {
        KeycloakBrowser browser = browser();
        Page switched = browser.switchLanguage(browser.openLogin(Map.of("ui_locales", "fr")), "ar");
        Page uiLocalesOnly = browser.openLogin(Map.of("ui_locales", "fr"));
        Page withKcLocale = browser.openLogin(Map.of("ui_locales", "fr", "kc_locale", "fr"));

        record("G3 page after switch", switched.spike("locale"));
        record("G3 same browser, ui_locales=fr", uiLocalesOnly.spike("locale"));
        record("G3 same browser, ui_locales=fr + kc_locale=fr", withKcLocale.spike("locale"));
        // finding: ui_locales alone already beats the earlier switch (cookie): kc_locale adds nothing
        assertThat(switched.spike("locale")).startsWith("ar|");
        assertThat(uiLocalesOnly.spike("locale")).startsWith("fr|");
        assertThat(withKcLocale.spike("locale")).startsWith("fr|");
    }

    // ----------------------------------------------------------------------------------- helpers

    /** A sign-in attempt from a fresh browser on the French login page. */
    private static Page loginAttempt(Map<String, String> credentials) throws Exception {
        KeycloakBrowser browser = browser();
        return browser.submit(browser.openLogin(Map.of("ui_locales", "fr")), credentials);
    }

    private static Page requestReset(String email, Map<String, String> authorize, String switchTo) throws Exception {
        KeycloakBrowser browser = browser();
        Page forgot = browser.forgotPassword(browser.openLogin(authorize));
        if (switchTo != null) {
            forgot = browser.switchLanguage(forgot, switchTo);
        }
        return browser.submit(forgot, Map.of("username", email));
    }

    private static String mailLanguage(String to) throws InterruptedException {
        JsonNode mail = waitForMail(to);
        String subject = mail.get("Subject").asString();
        return (ARABIC.matcher(subject).find() ? "ar" : "fr") + " (" + subject + ")";
    }

    /** Page id, message type + key(s), field errors + key(s). */
    private static String describe(Page page) {
        if (page.spike("page") == null) {
            return "HTTP " + page.status() + " -> " + page.location();
        }
        StringBuilder out = new StringBuilder("HTTP ")
                .append(page.status())
                .append(" page=")
                .append(page.spike("page"));
        String message = page.spike("message");
        if (message != null) {
            Matcher type = Pattern.compile("<div id=\"spike-message\" data-type=\"([a-z]+)\"")
                    .matcher(page.body());
            out.append(" message[")
                    .append(type.find() ? type.group(1) : "?")
                    .append("]=")
                    .append(keysOf(message));
        }
        for (String field : List.of(
                "global",
                "username",
                "password",
                "password-new",
                "password-confirm",
                "email",
                "firstName",
                "lastName")) {
            String text = page.spike("field-" + field);
            if (text != null) {
                out.append(" field[").append(field).append("]=").append(keysOf(text));
            }
        }
        for (String name : List.of("required-actions", "action-uri", "page-redirect", "client", "message-header")) {
            String value = page.spike(name);
            if (value != null) {
                out.append(' ').append(name).append('=').append(value.replaceAll("\\?.*", "?..."));
            }
        }
        return out.toString();
    }

    private static String keysOf(String text) {
        if (text.startsWith("KEY:")) {
            return "[" + text.substring(4) + "]";
        }
        List<String> keys = new ArrayList<>();
        MESSAGES.forEach((key, pattern) -> {
            if (pattern.matcher(text).matches()) {
                keys.add(key);
            }
        });
        return keys.isEmpty() ? "\"" + text + "\"" : keys.toString();
    }

    private static void loadMessages() throws Exception {
        Path jar = Files.createTempFile("keycloak-themes", ".jar");
        keycloak.copyFileFromContainer(THEMES_JAR, jar.toString());
        Properties properties = new Properties();
        try (ZipFile zip = new ZipFile(jar.toFile());
                InputStreamReader reader = new InputStreamReader(
                        zip.getInputStream(zip.getEntry("theme/base/login/messages/messages_fr.properties")),
                        StandardCharsets.UTF_8)) {
            properties.load(reader);
        }
        Files.deleteIfExists(jar);
        properties.stringPropertyNames().stream().sorted().forEach(key -> {
            String value = properties.getProperty(key).replace("''", "'").strip();
            StringBuilder regex = new StringBuilder();
            for (String part : value.split("\\{\\d+[^}]*}", -1)) {
                if (!regex.isEmpty()) {
                    regex.append(".*?");
                }
                regex.append(Pattern.quote(part));
            }
            if (!value.replaceAll("\\{\\d+[^}]*}", "").isBlank()) {
                MESSAGES.put(key, Pattern.compile(regex.toString(), Pattern.DOTALL));
            }
        });
    }

    private static void record(String item, String finding) {
        FINDINGS.put(item, finding);
    }

    private static String firstMatch(String body, String regex) {
        Matcher matcher = Pattern.compile(regex).matcher(body);
        return matcher.find() ? matcher.group() : "none";
    }

    private static String actionLink(String email) throws InterruptedException {
        Matcher link = ACTION_LINK.matcher(mailText(waitForMail(email)));
        assertThat(link.find()).isTrue();
        return link.group(1).replace("&amp;", "&");
    }

    /** A fresh user with stored {@code locale}, optionally with {@link #PASSWORD}; returns the e-mail. */
    private static String createUser(String locale, boolean withPassword) throws Exception {
        String email = "spike." + shortId() + "@example.tn";
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("username", email);
        user.put("email", email);
        user.put("enabled", true);
        user.put("emailVerified", true);
        user.put("attributes", Map.of("locale", List.of(locale)));
        if (withPassword) {
            user.put("firstName", "Amel");
            user.put("lastName", "Ben Salah");
            user.put("credentials", List.of(Map.of("type", "password", "value", PASSWORD, "temporary", false)));
        }
        admin().post()
                .uri("/users")
                .contentType(MediaType.APPLICATION_JSON)
                .body(user)
                .retrieve()
                .toBodilessEntity();
        return email;
    }

    private static JsonNode user(String email) throws Exception {
        return JSON.readTree(admin().get()
                        .uri("/users?email={e}&exact=true", email)
                        .retrieve()
                        .body(String.class))
                .get(0);
    }

    private static String userId(String email) throws Exception {
        return user(email).get("id").asString();
    }

    private static String storedLocale(String email) throws Exception {
        return user(email).path("attributes").path("locale").toString();
    }

    private static KeycloakBrowser browser() {
        return new KeycloakBrowser(keycloak.getAuthServerUrl());
    }

    private static KeycloakUserAdminClient adapter() throws Exception {
        return new KeycloakUserAdminClient(admin());
    }

    /** Master-realm administrator on the myschool realm's admin API. */
    private static RestClient admin() throws Exception {
        HttpResponse<String> response = HttpClient.newHttpClient()
                .send(
                        HttpRequest.newBuilder(URI.create(
                                        keycloak.getAuthServerUrl() + "/realms/master/protocol/openid-connect/token"))
                                .header("Content-Type", "application/x-www-form-urlencoded")
                                .POST(HttpRequest.BodyPublishers.ofString(KeycloakBrowser.form(Map.of(
                                        "grant_type",
                                        "password",
                                        "client_id",
                                        "admin-cli",
                                        "username",
                                        keycloak.getAdminUsername(),
                                        "password",
                                        keycloak.getAdminPassword()))))
                                .build(),
                        HttpResponse.BodyHandlers.ofString());
        String token = JSON.readTree(response.body()).get("access_token").asString();
        return RestClient.builder()
                .baseUrl(keycloak.getAuthServerUrl() + "/admin/realms/" + MySchoolKeycloak.REALM)
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
    }

    private static RestClient mailpitApi() {
        return RestClient.create("http://" + mailpit.getHost() + ":" + mailpit.getMappedPort(8025));
    }

    private static JsonNode waitForMail(String to) throws InterruptedException {
        for (int i = 0; i < 30; i++) {
            JsonNode messages = JSON.readTree(mailpitApi()
                            .get()
                            .uri("/api/v1/search?query={q}", "to:\"" + to + "\"")
                            .retrieve()
                            .body(String.class))
                    .get("messages");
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

    private static String shortId() {
        return UUID.randomUUID().toString().substring(0, 8);
    }
}
