package com.myschool.identity.internal.keycloak;

import static com.myschool.identity.internal.keycloak.KeycloakBrowser.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.keycloak.KeycloakBrowser.Page;
import dasniko.testcontainers.keycloak.KeycloakContainer;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.text.MessageFormat;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * F-007 CP5 (design 6.1): the real {@code myschool} login and e-mail theme on Keycloak 26.8.2, page by page, in
 * French and Arabic. Expected texts are formatted from the theme's own bundles (test resources copied from
 * {@code docker/keycloak}), so these tests pin the mapping (which key shows where, which numbers, which
 * direction), not the copy. Keycloak behaviours behind the mapping are pinned by {@link KeycloakBehaviourIT}.
 */
class KeycloakThemeIT {

    private static final String PASSWORD = "Theme-pass-2026!";
    private static final String NEW_PASSWORD = "Theme-new-pass-2026!";
    private static final String WRONG = "Wrong-pass-2026!";
    /** Our clients' app URL: navigation links ("Retour à MySchool", accept page) may point there, nothing else. */
    private static final String APP_ORIGIN = "http://localhost:3000";

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Pattern ARABIC = Pattern.compile("\\p{IsArabic}");
    /** B1: Arabic-Indic (U+0660-0669) and extended Arabic-Indic (U+06F0-06F9) digits; the theme shows Latin only. */
    private static final String ARABIC_INDIC_DIGIT = "[\\u0660-\\u0669\\u06F0-\\u06F9]";

    private static final Pattern ACTION_LINK =
            Pattern.compile("(https?://[^\\s\"<>]+/login-actions/action-token\\?[^\\s\"<>]+)");
    private static final Pattern TAG = Pattern.compile("<([a-zA-Z][a-zA-Z0-9]*)\\b([^>]*)>");
    private static final Pattern ATTRIBUTE = Pattern.compile("([a-zA-Z_:][-a-zA-Z0-9_:.]*)\\s*=\\s*\"([^\"]*)\"");
    private static final Pattern CSS_URL = Pattern.compile("url\\(\\s*['\"]?([^'\")]+)['\"]?\\s*\\)");
    private static final Pattern ABSOLUTE = Pattern.compile("(?i)^(?:https?:)?//([^/?#]+)");
    private static final Set<String> RESOURCE_ATTRIBUTES =
            Set.of("src", "srcset", "action", "formaction", "poster", "data", "background");
    private static final List<String> DESIGNED_IDS_LOGIN = List.of("kc-form-login", "username", "password", "kc-login");

    private static final Map<String, Properties> LOGIN_BUNDLES = new LinkedHashMap<>();
    private static final Map<String, Properties> EMAIL_BUNDLES = new LinkedHashMap<>();

    private static Network network;
    private static GenericContainer<?> mailpit;
    private static KeycloakContainer keycloak;
    private static String keycloakOrigin;

    @BeforeAll
    static void start() throws Exception {
        for (String language : List.of("fr", "ar")) {
            LOGIN_BUNDLES.put(language, bundle("login", language));
            EMAIL_BUNDLES.put(language, bundle("email", language));
        }
        network = Network.newNetwork();
        mailpit = MySchoolKeycloak.mailpit(network);
        mailpit.start();
        keycloak = MySchoolKeycloak.create(network);
        keycloak.start();
        Matcher origin = ABSOLUTE.matcher(keycloak.getAuthServerUrl());
        assertThat(origin.find()).isTrue();
        keycloakOrigin = origin.group(1);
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

    // =========================================================================================== login

    // AC-1, AC-3, AC-5, AC-7, AC-42: login page layout, lang/dir, kept ids, attributes, no remember me / sign-up
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void loginPage_rendersLayoutLangDirKeptIdsAndAttributes(String lang) throws Exception {
        Page login = browser().openLogin(Map.of("ui_locales", lang));

        assertDesignedPage(login, lang, "ms.login.docTitle", "ms.login.title");
        assertIds(login, DESIGNED_IDS_LOGIN);
        assertThat(inputTag(login, "username"))
                .contains("type=\"text\"", "name=\"username\"", "inputmode=\"email\"", "autocomplete=\"username\"")
                .contains("autocapitalize=\"none\"", "spellcheck=\"false\"", "dir=\"ltr\"", " required")
                .doesNotContain("value=");
        assertThat(inputTag(login, "password"))
                .contains("type=\"password\"", "name=\"password\"", "autocomplete=\"current-password\"", " required")
                .doesNotContain("value=");
        assertThat(login.body())
                .doesNotContain("name=\"rememberMe\"")
                .doesNotContain("registrations")
                .contains("login-actions/reset-credentials");
        assertThat(text(login.body())).contains(msg(lang, "ms.login.forgot"), msg(lang, "ms.login.inviteOnly"));
        // AC-4: language switch, current language marked
        assertThat(login.body())
                .containsPattern("<a href=\"[^\"]*kc_locale=fr[^\"]*\" lang=\"fr\" hreflang=\"fr\"")
                .containsPattern("<a href=\"[^\"]*kc_locale=ar[^\"]*\" lang=\"ar\" hreflang=\"ar\"")
                .containsPattern(
                        "lang=\"" + lang + "\" hreflang=\"" + lang + "\" dir=\"[a-z]+\" aria-current=\"true\"");
    }

    // AC-4: the language link reloads the same page in the other language
    @Test
    void loginPage_languageSwitch_samePageInArabic() throws Exception {
        KeycloakBrowser browser = browser();
        Page arabic = browser.switchLanguage(browser.openLogin(Map.of("ui_locales", "fr")), "ar");

        assertDesignedPage(arabic, "ar", "ms.login.docTitle", "ms.login.title");
        assertIds(arabic, DESIGNED_IDS_LOGIN);
    }

    // AC-9, AC-10 (CP0 item 1), AC-15 (CP0 item 6b): wrong password, unknown e-mail and locked account render
    // the identical alert and identical field marking; nothing but the echoed e-mail differs in what users see
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void loginFailures_wrongPasswordUnknownEmailLocked_identicalAlertAndMarking(String lang) throws Exception {
        String wrongPasswordUser = createUser(lang, true, List.of());
        String lockedUser = createUser(lang, true, List.of());
        String unknown = "nobody." + shortId() + "@example.tn";

        Page wrongPassword = loginAttempt(lang, credentials(wrongPasswordUser, WRONG));
        Page unknownEmail = loginAttempt(lang, credentials(unknown, WRONG));
        KeycloakBrowser lockBrowser = browser();
        Page fail1 =
                lockBrowser.submit(lockBrowser.openLogin(Map.of("ui_locales", lang)), credentials(lockedUser, WRONG));
        Page fail2 = lockBrowser.submit(fail1, credentials(lockedUser, WRONG));
        Thread.sleep(500);
        Page lockedRight = lockBrowser.submit(fail2, credentials(lockedUser, PASSWORD));
        Page lockedWrong = lockBrowser.submit(lockedRight, credentials(lockedUser, WRONG));

        String expectedAlert = msg(lang, "ms.login.err.invalid") + " " + msg(lang, "ms.login.err.lockHint");
        for (Page page : List.of(wrongPassword, unknownEmail, lockedRight, lockedWrong)) {
            assertDesignedPage(page, lang, "ms.login.docTitle", "ms.login.title");
            assertIds(page, DESIGNED_IDS_LOGIN);
            assertThat(text(element(page.body(), "ms-alert"))).isEqualTo(expectedAlert);
            assertThat(element(page.body(), "ms-alert")).contains("role=\"alert\"");
            assertThat(page.body()).doesNotContain("ms-error-summary").doesNotContain("input-error-");
            assertThat(inputTag(page, "username")).contains("aria-invalid=\"true\"");
            assertThat(inputTag(page, "password"))
                    .contains("aria-invalid=\"true\"")
                    .doesNotContain("value=");
        }
        // same marking, attribute by attribute (only the echoed e-mail value may differ)
        String usernameMarking = withoutValue(inputTag(wrongPassword, "username"));
        String passwordMarking = inputTag(wrongPassword, "password");
        for (Page page : List.of(unknownEmail, lockedRight, lockedWrong)) {
            assertThat(withoutValue(inputTag(page, "username"))).isEqualTo(usernameMarking);
            assertThat(inputTag(page, "password")).isEqualTo(passwordMarking);
            assertThat(visibleText(page)).isEqualTo(visibleText(wrongPassword));
        }
        assertThat(inputTag(unknownEmail, "username")).contains("value=\"" + unknown + "\"");

        // AC-15: the forgot page is prefilled with what was typed (auth.attemptedUsername)
        Page forgot = lockBrowser.forgotPassword(lockedWrong);
        assertDesignedPage(forgot, lang, "ms.forgot.docTitle", "ms.forgot.title");
        assertThat(inputTag(forgot, "username")).contains("value=\"" + lockedUser + "\"");
    }

    // AC-11 (CP0 item 2): a disabled account shows its own message only after the right password
    @Test
    void loginDisabledAccount_rightPasswordOwnMessage_wrongPasswordNeutral() throws Exception {
        String email = createUser("fr", true, List.of());
        Map<String, Object> user = JSON.convertValue(user(email), Map.class);
        user.put("enabled", false);
        admin().put()
                .uri("/users/{id}", userId(email))
                .contentType(MediaType.APPLICATION_JSON)
                .body(user)
                .retrieve()
                .toBodilessEntity();

        Page wrong = loginAttempt("fr", credentials(email, WRONG));
        Page right = loginAttempt("fr", credentials(email, PASSWORD));

        assertThat(text(element(wrong.body(), "ms-alert")))
                .isEqualTo(msg("fr", "ms.login.err.invalid") + " " + msg("fr", "ms.login.err.lockHint"));
        assertDesignedPage(right, "fr", "ms.login.docTitle", "ms.login.title");
        assertThat(text(element(right.body(), "ms-alert"))).isEqualTo(msg("fr", "ms.login.err.disabled"));
    }

    // AC-12 (CP0 item 10, spec S3): an empty field is reported as the AC-9 alert
    @Test
    void loginEmptyPassword_neutralAlert() throws Exception {
        Page empty = loginAttempt("fr", credentials(createUser("fr", true, List.of()), ""));

        assertThat(text(element(empty.body(), "ms-alert")))
                .isEqualTo(msg("fr", "ms.login.err.invalid") + " " + msg("fr", "ms.login.err.lockHint"));
    }

    // ========================================================================================= forgot

    // AC-15, AC-16, AC-17 (CP0 item 17): forgot page; known and unknown e-mail -> identical login page with the
    // sent alert; a mail only for the known address
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void forgotPassword_knownVsUnknown_identicalSentPage_mailOnlyForKnown(String lang) throws Exception {
        String known = createUser(lang, true, List.of());
        String unknown = "nobody." + shortId() + "@example.tn";
        KeycloakBrowser browser = browser();
        Page forgot = browser.forgotPassword(browser.openLogin(Map.of("ui_locales", lang)));

        assertDesignedPage(forgot, lang, "ms.forgot.docTitle", "ms.forgot.title");
        assertIds(forgot, List.of("kc-reset-password-form", "username"));
        assertThat(inputTag(forgot, "username"))
                .contains("inputmode=\"email\"", "autocomplete=\"username\"", "dir=\"ltr\"", " required");
        assertThat(forgot.body()).contains("ms-flip");
        assertThat(text(forgot.body())).contains(msg(lang, "ms.backToLogin"));

        Page emptySubmit = browser.submit(forgot, Map.of("username", ""));
        assertThat(emptySubmit.body()).contains("id=\"ms-error-summary\"", "href=\"#username\"");
        assertThat(text(element(emptySubmit.body(), "input-error-username")))
                .isEqualTo(msg(lang, "missingUsernameMessage"));
        assertThat(inputTag(emptySubmit, "username")).contains("aria-invalid=\"true\"", "input-error-username");

        Page sentKnown = requestReset(known, lang);
        Page sentUnknown = requestReset(unknown, lang);

        for (Page page : List.of(sentKnown, sentUnknown)) {
            assertDesignedPage(page, lang, "ms.login.docTitle", "ms.login.title");
            assertIds(page, DESIGNED_IDS_LOGIN);
            assertThat(text(element(page.body(), "ms-alert")))
                    .isEqualTo(msg(lang, "ms.login.sent.title") + " " + msg(lang, "ms.login.sent.body"));
            assertThat(element(page.body(), "ms-alert")).contains("ms-alert-ok", "role=\"status\"");
        }
        assertThat(visibleText(sentUnknown)).isEqualTo(visibleText(sentKnown));
        assertThat(waitForMail(known)).isNotNull();
        Thread.sleep(1000);
        assertThat(mailsTo(unknown)).isEmpty();
    }

    // ================================================================================ reset (e-mail + pages)

    // AC-22..24, AC-26, AC-32: reset e-mail; choose-password page from the link in a browser without session:
    // history error, then "Mot de passe modifié"
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void resetFlow_emailPasswordPageHistoryErrorAndPasswordChangedInfo(String lang) throws Exception {
        String email = createUser(lang, true, List.of());
        requestReset(email, lang);

        JsonNode mail = message(waitForMail(email));
        String link = assertEmail(mail, lang, "passwordResetSubject");
        assertThat(text(mail.get("HTML").asString()))
                .contains(emailMsg(lang, "ms.email.hello", "Amel"))
                .contains(emailMsg(lang, "ms.email.reset.cta"))
                .contains(emailMsg(lang, "ms.email.reset.validity", emailMsg(lang, "ms.expiry.minutes.many", "30")))
                .contains(emailMsg(lang, "ms.email.reset.ignore"));
        assertThat(mail.get("Text").asString())
                .contains(emailMsg(lang, "ms.email.reset.validity", emailMsg(lang, "ms.expiry.minutes.many", "30")));

        KeycloakBrowser fresh = browser();
        Page password = fresh.proceedUntilForm(fresh.open(link));
        assertPasswordPage(password, lang);
        assertThat(inputTag(password, "username")).contains("value=\"" + email + "\"");

        Page history = fresh.submit(password, Map.of("password-new", PASSWORD, "password-confirm", PASSWORD));
        assertPasswordError(history, lang, "password-new", msg(lang, "invalidPasswordHistoryMessage"), "history");

        Page done = fresh.submit(history, Map.of("password-new", NEW_PASSWORD, "password-confirm", NEW_PASSWORD));
        assertDesignedPage(done, lang, "ms.done.reset.docTitle", "ms.done.reset.title");
        assertThat(done.body()).contains("ms-badge-ok", "data-autofocus-title");
        assertThat(text(done.body())).contains(msg(lang, "ms.done.reset.body"), msg(lang, "ms.done.reset.cta"));
    }

    // ============================================================================ invitation (e-mail + pages)

    // AC-18..24, AC-27, AC-32: activation e-mail (no first name), intro with 2 steps, profile page and its errors,
    // tampered e-mail, password page and its errors, "Votre compte est prêt"
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void invitationFlow_emailIntroProfilePasswordAndAccountReady(String lang) throws Exception {
        String email = createUser(lang, false, List.of());
        String accept = APP_ORIGIN + "/" + lang + "/invitations/" + KeycloakBrowser.randomUrlSafe(32) + "/accept";
        adapter()
                .executeActionsEmail(
                        userId(email),
                        List.of(KeycloakUserAdminClient.UPDATE_PROFILE, KeycloakUserAdminClient.UPDATE_PASSWORD),
                        "myschool-invitations",
                        accept,
                        86400);

        // AC-32 activation e-mail, both steps, greeting without name, 24 hours
        JsonNode mail = message(waitForMail(email));
        String link = assertEmail(mail, lang, "executeActionsSubject");
        String validity = emailMsg(lang, "ms.email.setup.validity", emailMsg(lang, "ms.expiry.hours.many", "24"));
        assertThat(text(mail.get("HTML").asString()))
                .contains(emailMsg(lang, "ms.email.helloNoName"))
                .contains(emailMsg(lang, "ms.email.setup.body.both"))
                .contains(emailMsg(lang, "ms.email.setup.cta"))
                .contains(validity);
        assertThat(mail.get("Text").asString()).contains(emailMsg(lang, "ms.email.helloNoName"), validity);

        // AC-18 intro
        KeycloakBrowser browser = browser();
        Page intro = browser.follow(browser.open(link));
        assertDesignedPage(intro, lang, "ms.actions.docTitle", "ms.actions.title");
        assertThat(listItems(intro.body(), "ms-steps"))
                .containsExactly(
                        "1 " + msg(lang, "ms.actions.step.UPDATE_PROFILE"),
                        "2 " + msg(lang, "ms.actions.step.UPDATE_PASSWORD"));
        assertThat(text(intro.body())).contains(msg(lang, "ms.actions.personal"), msg(lang, "ms.actions.start"));
        assertThat(intro.body()).doesNotContain("<form");

        // AC-19 profile
        Page profile = browser.proceedUntilForm(intro);
        assertDesignedPage(profile, lang, "ms.profile.docTitle", "ms.profile.title");
        assertIds(profile, List.of("firstName", "lastName", "email"));
        assertThat(inputTag(profile, "email"))
                .contains("readonly", "aria-readonly=\"true\"", "value=\"" + email + "\"")
                .doesNotContain("name=");
        assertThat(inputTag(profile, "firstName")).contains("dir=\"auto\"", "autocomplete=\"given-name\"", " required");
        assertThat(inputTag(profile, "lastName")).contains("dir=\"auto\"", "autocomplete=\"family-name\"", " required");
        assertThat(profile.body()).doesNotContain("name=\"username\"").doesNotContain("ms-error-summary");
        assertThat(text(profile.body())).contains(msg(lang, "ms.profile.emailHelp"));

        // AC-20 (CP0 item 4): generic user-profile keys mapped per field
        Page empty = browser.submit(profile, Map.of("firstName", "", "lastName", ""));
        assertProfileErrors(empty, lang, msg(lang, "ms.profile.err.firstName"), msg(lang, "ms.profile.err.lastName"));
        Page tooLong = browser.submit(empty, Map.of("firstName", "A".repeat(256), "lastName", "Ben Salah"));
        assertProfileErrors(tooLong, lang, msg(lang, "error-invalid-length", "", "", "255"), null);
        assertThat(inputTag(tooLong, "firstName")).contains("value=\"" + "A".repeat(256) + "\"");
        assertThat(inputTag(tooLong, "lastName")).contains("value=\"Ben Salah\"");
        String forbidden = msg(lang, "error-person-name-invalid-character");
        Page invalidChars = browser.submit(tooLong, Map.of("firstName", "Amel$", "lastName", "Ben<Salah>"));
        assertProfileErrors(invalidChars, lang, forbidden, forbidden);

        // AC-21 (CP0 item 12): a tampered e-mail is refused, the stored e-mail is unchanged
        Page tampered = browser.submit(
                invalidChars,
                Map.of("email", "other." + shortId() + "@example.tn", "firstName", "Amel", "lastName", "Ben Salah"));
        assertThat(tampered.body()).contains("id=\"ms-error-summary\"", "href=\"#email\"", "id=\"input-error-email\"");
        assertThat(user(email).get("email").asString()).isEqualTo(email);

        // AC-22..24 password page
        Page password = browser.proceedUntilForm(
                browser.submit(tampered, Map.of("firstName", "Amel", "lastName", "Ben Salah")));
        assertPasswordPage(password, lang);
        Page tooShort = browser.submit(password, Map.of("password-new", "court", "password-confirm", "court"));
        assertPasswordError(
                tooShort,
                lang,
                "password-new",
                msg(lang, "invalidPasswordMinLengthMessage", policy("length")),
                "length");
        String longPassword = "Aa1!".repeat(33);
        Page tooLongPassword =
                browser.submit(tooShort, Map.of("password-new", longPassword, "password-confirm", longPassword));
        assertPasswordError(
                tooLongPassword,
                lang,
                "password-new",
                msg(lang, "invalidPasswordMaxLengthMessage", policy("maxLength")),
                "length");
        Page mismatch = browser.submit(
                tooLongPassword, Map.of("password-new", NEW_PASSWORD, "password-confirm", "Other-pass-2026!"));
        assertPasswordError(mismatch, lang, "password-confirm", msg(lang, "notMatchPasswordMessage"), null);
        Page emptyPassword = browser.submit(mismatch, Map.of("password-new", "", "password-confirm", ""));
        assertPasswordError(emptyPassword, lang, "password-new", msg(lang, "missingPasswordMessage"), null);
        Page notEmail = browser.submit(emptyPassword, Map.of("password-new", email, "password-confirm", email));
        assertPasswordError(notEmail, lang, "password-new", msg(lang, "invalidPasswordNotEmailMessage"), "notEmail");
        assertThat(msg(lang, "invalidPasswordNotUsernameMessage"))
                .isEqualTo(msg(lang, "invalidPasswordNotEmailMessage"));

        // AC-27 account ready -> accept page
        Page done = browser.submit(notEmail, Map.of("password-new", PASSWORD, "password-confirm", PASSWORD));
        assertDesignedPage(done, lang, "ms.done.setup.docTitle", "ms.done.setup.title");
        assertThat(done.body()).contains("href=\"" + accept + "\"", "ms-badge-ok");
        assertThat(text(done.body())).contains(msg(lang, "ms.done.setup.body"), msg(lang, "ms.done.setup.cta"));
    }

    // AC-18 (single action), AC-32: existing user, password only: one step, greeting with first name
    @Test
    void invitationPasswordOnly_emailBodyAndIntroOneStep() throws Exception {
        String email = createUser("fr", true, List.of());
        adapter()
                .executeActionsEmail(
                        userId(email),
                        List.of(KeycloakUserAdminClient.UPDATE_PASSWORD),
                        "myschool-invitations",
                        APP_ORIGIN + "/fr/invitations/" + KeycloakBrowser.randomUrlSafe(32) + "/accept",
                        86400);

        JsonNode mail = message(waitForMail(email));
        String link = assertEmail(mail, "fr", "executeActionsSubject");
        assertThat(text(mail.get("HTML").asString()))
                .contains(emailMsg("fr", "ms.email.hello", "Amel"))
                .contains(emailMsg("fr", "ms.email.setup.body.passwordOnly"))
                .doesNotContain(emailMsg("fr", "ms.email.setup.body.both"));

        KeycloakBrowser browser = browser();
        Page intro = browser.follow(browser.open(link));
        assertDesignedPage(intro, "fr", "ms.actions.docTitle", "ms.actions.title");
        assertThat(listItems(intro.body(), "ms-steps"))
                .containsExactly("1 " + msg("fr", "ms.actions.step.UPDATE_PASSWORD"));
    }

    // ========================================================================= error, expired, logout pages

    // AC-30 link expired or used (CP0 item 7): invalid action token
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void errorPage_invalidActionToken_linkVariant(String lang) throws Exception {
        KeycloakBrowser browser = browserIn(lang);
        Page error = browser.follow(
                browser.open(realmUrl() + "/login-actions/action-token?key=bogus&client_id=myschool-web"));

        assertThat(error.status()).isEqualTo(400);
        assertErrorPage(error, lang, "link");
        assertThat(error.body())
                .containsPattern("href=\"[^\"]*login-actions/reset-credentials[^\"]*client_id=myschool-web");
        assertThat(text(error.body())).contains(msg(lang, "ms.error.link.cta"), msg(lang, "ms.backToLogin"));
    }

    // AC-30 cookies blocked: the login form posted by a browser without Keycloak's cookies
    @Test
    void errorPage_formPostedWithoutCookies_cookieVariant() throws Exception {
        Page login = browser().openLogin(Map.of("ui_locales", "fr"));

        Page error = browser().submit(login, credentials("someone@example.tn", WRONG));

        assertErrorPage(error, "fr", "cookie");
        assertThat(text(error.body())).contains(msg("fr", "ms.error.cookie.cta"));
    }

    // AC-30 another account signed in: the other account's username is never shown
    @Test
    void errorPage_actionLinkWhileOtherUserSignedIn_otherVariantWithoutUsername() throws Exception {
        String signedIn = createUser("fr", true, List.of());
        String invitee = createUser("fr", false, List.of());
        KeycloakBrowser browser = browser();
        Page callback = browser.submit(browser.openLogin(Map.of("ui_locales", "fr")), credentials(signedIn, PASSWORD));
        assertThat(callback.location()).startsWith(KeycloakBrowser.CALLBACK);
        adapter()
                .executeActionsEmail(
                        userId(invitee),
                        List.of(KeycloakUserAdminClient.UPDATE_PASSWORD),
                        "myschool-invitations",
                        APP_ORIGIN + "/fr/invitations/" + KeycloakBrowser.randomUrlSafe(32) + "/accept",
                        86400);

        Page error = browser.follow(browser.open(actionLink(invitee)));

        assertErrorPage(error, "fr", "other");
        assertThat(error.body()).doesNotContain(signedIn).doesNotContain(signedIn.substring(0, signedIn.indexOf('@')));
        assertThat(error.body()).contains("/protocol/openid-connect/logout");
        assertThat(text(error.body())).contains(msg("fr", "ms.error.other.cta"), msg("fr", "ms.backToApp"));
    }

    // AC-30 anything else: generic variant; the raw Keycloak message is never shown
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void errorPage_invalidRedirectUri_genericVariantNoRawMessage(String lang) throws Exception {
        KeycloakBrowser browser = browserIn(lang);
        Page error = browser.follow(browser.open(
                browser.authorizeUrl(Map.of("redirect_uri", "https://evil.example/cb", "ui_locales", lang))));

        assertErrorPage(error, lang, "generic");
        assertThat(error.body()).doesNotContain("redirect_uri").doesNotContain("evil.example");
        assertThat(error.body()).contains("href=\"" + APP_ORIGIN);
    }

    // AC-29 page expired: an old login form resubmitted after the flow moved on
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void pageExpired_oldLoginFormResubmitted_restartAndContinueLinks(String lang) throws Exception {
        String email = createUser(lang, true, List.of("UPDATE_PASSWORD"));
        KeycloakBrowser browser = browser();
        Page login = browser.openLogin(Map.of("ui_locales", lang));
        Page password = browser.submit(login, credentials(email, PASSWORD));
        assertThat(password.body()).contains("id=\"password-new\"");

        Page expired = browser.submit(login, credentials(email, PASSWORD));

        assertDesignedPage(expired, lang, "ms.expired.docTitle", "ms.expired.title");
        assertIds(expired, List.of("loginRestartLink", "loginContinueLink"));
        assertThat(expired.body()).contains("ms-badge-warn", "data-autofocus-title");
        assertThat(text(expired.body()))
                .contains(
                        msg(lang, "ms.expired.body"),
                        msg(lang, "ms.expired.restart"),
                        msg(lang, "ms.expired.continue"));
    }

    // AC-28, AC-31 fallback logout (no id_token_hint): confirm page, then "Vous êtes déconnecté"
    @ParameterizedTest
    @ValueSource(strings = {"fr", "ar"})
    void logoutWithoutIdTokenHint_confirmPageThenLoggedOutInfo(String lang) throws Exception {
        String email = createUser(lang, true, List.of());
        KeycloakBrowser browser = browser();
        browser.submit(browser.openLogin(Map.of("ui_locales", lang)), credentials(email, PASSWORD));

        Page confirm = browser.follow(browser.open(realmUrl() + "/protocol/openid-connect/logout?kc_locale=" + lang));
        assertDesignedPage(confirm, lang, "ms.logout.docTitle", "ms.logout.title");
        assertIds(confirm, List.of("kc-logout-confirm", "kc-logout"));
        assertThat(text(confirm.body())).contains(msg(lang, "ms.logout.body"), msg(lang, "ms.backToApp"));

        Page loggedOut = browser.submit(
                confirm, Map.of("session_code", hiddenValue(confirm, "session_code"), "confirmLogout", ""));
        assertDesignedPage(loggedOut, lang, "ms.loggedOut.docTitle", "ms.loggedOut.title");
        assertThat(loggedOut.body()).contains("ms-badge-ok", "data-autofocus-title", "href=\"" + APP_ORIGIN);
        assertThat(text(loggedOut.body())).contains(msg(lang, "ms.loggedOut.body"), msg(lang, "ms.loggedOut.cta"));
    }

    // AC-6: a base page we do not design (CONFIGURE_TOTP) renders inside our layout
    @Test
    void undesignedBasePage_configureTotp_rendersInsideOurLayout() throws Exception {
        String email = createUser("fr", true, List.of("CONFIGURE_TOTP"));
        KeycloakBrowser browser = browser();

        Page totp = browser.submit(browser.openLogin(Map.of("ui_locales", "fr")), credentials(email, PASSWORD));

        assertThat(totp.status()).isEqualTo(200);
        assertThat(totp.body()).contains("class=\"ms-shell\"", "class=\"ms-panel\"", "<main id=\"ms-main\"");
        assertThat(count(totp.body(), "<h1")).isEqualTo(1);
        assertThat(totp.body()).contains("<html lang=\"fr\" dir=\"ltr\">").containsPattern("<form[^>]*action=");
        assertNoPatternFly(totp.body());
    }

    // ======================================================================================= resources

    // AC-5, design 1.7: CSS, JS and fonts come from Keycloak itself; the CSS uses logical properties only
    @Test
    void themeResources_servedByKeycloak_noExternalUrlAndLogicalCssOnly() throws Exception {
        Page login = browser().openLogin(Map.of("ui_locales", "fr"));
        String cssUrl = attribute(login.body(), "<link[^>]*rel=\"stylesheet\"[^>]*>", "href");
        String jsUrl = attribute(login.body(), "<script[^>]*src=[^>]*>", "src");
        assertThat(cssUrl).endsWith("/css/myschool.css");
        assertThat(jsUrl).endsWith("/js/myschool.js");

        HttpResponse<String> css = get(cssUrl);
        HttpResponse<String> js = get(jsUrl);
        assertThat(css.statusCode()).isEqualTo(200);
        assertThat(js.statusCode()).isEqualTo(200);

        Matcher urls = CSS_URL.matcher(css.body());
        int fonts = 0;
        while (urls.find()) {
            String url = urls.group(1);
            assertThat(url).as("CSS url()").doesNotContainPattern("(?i)^(https?:)?//");
            if (url.endsWith(".woff2")) {
                fonts++;
                HttpResponse<String> font =
                        get(URI.create(absolute(cssUrl)).resolve(url).toString());
                assertThat(font.statusCode()).as(url).isEqualTo(200);
            }
        }
        assertThat(fonts).isEqualTo(3);
        // IMP-005: the flags of the language switch
        Matcher flags = Pattern.compile("<img src=\"([^\"]*/img/flag-(?:fr|ar)\\.svg)\"")
                .matcher(login.body());
        assertThat(flags.results().map(flag -> flag.group(1)).toList())
                .hasSize(2)
                .allSatisfy(url -> assertThat(get(url).statusCode()).isEqualTo(200));
        assertThat(css.body()).doesNotContain("@import");
        assertThat(js.body()).doesNotContainPattern("https?://");
        String declarations = css.body().replaceAll("(?s)/\\*.*?\\*/", "");
        assertThat(declarations)
                .as("physical CSS properties (design 1.7: logical properties only)")
                .doesNotContainPattern("(?i)(margin|padding|border)-(left|right)\\s*:")
                .doesNotContainPattern("(?i)(?<![-\\w])(left|right)\\s*:")
                .doesNotContainPattern("(?i)(text-align|float|clear)\\s*:\\s*(left|right)");
    }

    // ========================================================================================= helpers

    /** The shared layout of a designed page (design 1.4) plus AC-5 and no-leak checks. */
    private static void assertDesignedPage(Page page, String lang, String docTitleKey, String titleKey) {
        assertThat(page.status()).as("HTTP status of " + page.url()).isBetween(200, 499);
        String body = page.body();
        String dir = "ar".equals(lang) ? "rtl" : "ltr";
        assertThat(body).contains("<html lang=\"" + lang + "\" dir=\"" + dir + "\">");
        assertThat(body)
                .contains("class=\"ms-shell\"", "class=\"ms-panel\"", "class=\"ms-band\"", "class=\"ms-foot\"")
                .contains("<main id=\"ms-main\"", "ms-lang");
        // WCAG 2.4.1 skip link: first element of <body> (before the language switch), targets <main>
        String fromBody = body.substring(body.indexOf("<body"));
        assertThat(fromBody)
                .containsPattern("^<body[^>]*>\\s*<a class=\"ms-skip\" href=\"#ms-main\">"
                        + Pattern.quote(msg(lang, "ms.skip")) + "</a>");
        assertThat(fromBody.indexOf("class=\"ms-skip\"")).isLessThan(fromBody.indexOf("ms-lang"));
        assertThat(body).contains("<main id=\"ms-main\" class=\"ms-main\" tabindex=\"-1\">");
        assertThat(unescape(between(body, "<title>", "</title>"))).isEqualTo(msg(lang, docTitleKey));
        // exactly one h1, inside main, our page heading
        assertThat(count(body, "<h1")).isEqualTo(1);
        String main = between(body, "<main id=\"ms-main\"", "</main>");
        assertThat(main).contains("<h1 id=\"ms-title\"");
        assertThat(text(element(body, "ms-title"))).isEqualTo(msg(lang, titleKey));
        // panel: both welcome lines, each in its own language, the tagline in the current one
        assertThat(body)
                .contains("lang=\"fr\" dir=\"ltr\">" + msg(lang, "ms.panel.welcomeFr"))
                .contains("lang=\"ar\" dir=\"rtl\">" + msg(lang, "ms.panel.welcomeAr"));
        assertThat(text(body)).contains(msg(lang, "ms.panel.tagline"), msg(lang, "ms.footer"));
        assertNoPatternFly(body);
        assertNoInlineScript(body);
        assertOnlyKeycloakResources(body);
        assertNoRawKeys(body);
        // language of the visible text
        if ("ar".equals(lang)) {
            assertThat(text(element(body, "ms-title"))).containsPattern(ARABIC);
        } else {
            String withoutArabicElements = body.replaceAll("(?s)<(\\w+)[^>]*\\slang=\"ar\"[^>]*>.*?</\\1>", "");
            assertThat(text(withoutArabicElements)).doesNotContainPattern(ARABIC);
        }
    }

    private static void assertErrorPage(Page error, String lang, String variant) {
        assertDesignedPage(error, lang, "ms.error." + variant + ".docTitle", "ms.error." + variant + ".title");
        assertThat(error.body())
                .contains("ms-badge-err", "data-autofocus-title")
                .doesNotContain("<form");
        assertThat(text(error.body())).contains(msg(lang, "ms.error." + variant + ".body"));
    }

    private static void assertPasswordPage(Page page, String lang) throws Exception {
        assertDesignedPage(page, lang, "ms.password.docTitle", "ms.password.title");
        assertIds(page, List.of("password-new", "password-confirm", "username", "logout-sessions", "ms-pw-rules"));
        assertThat(inputTag(page, "password-new"))
                .contains("type=\"password\"", "autocomplete=\"new-password\"", "aria-describedby=\"ms-pw-rules\"")
                .doesNotContain("value=");
        assertThat(inputTag(page, "password-confirm"))
                .contains("type=\"password\"", "autocomplete=\"new-password\"")
                .doesNotContain("value=");
        assertThat(inputTag(page, "username")).contains("autocomplete=\"username\"", "readonly", "type=\"text\"");
        assertThat(inputTag(page, "logout-sessions")).contains("checked", "value=\"on\"");
        assertThat(page.body()).doesNotContain("ms-error-summary");
        // design 1.6 / CP0 item 9: the rules list repeats the realm policy numbers
        String rules = element(page.body(), "ms-pw-rules");
        assertThat(rules).contains("data-min-length=\"" + policy("length") + "\"");
        assertThat(listItems(rules, null))
                .containsExactly(
                        msg(lang, "ms.password.rule.length", policy("length")),
                        msg(lang, "ms.password.rule.notEmail"),
                        msg(lang, "ms.password.rule.history", policy("passwordHistory")));
        assertThat(rules).doesNotContain("ms-bad");
    }

    /** One error at a time: field message + summary link; both password fields empty; the matching rule red. */
    private static void assertPasswordError(Page page, String lang, String field, String expected, String badRule) {
        assertDesignedPage(page, lang, "ms.password.docTitle", "ms.password.title");
        String fieldError = text(element(page.body(), "input-error-" + field));
        // B1: Latin digits everywhere (app rule), even though Keycloak formats numbers with the ar locale
        assertThat(fieldError).isEqualTo(expected).doesNotContainPattern(ARABIC_INDIC_DIGIT);
        assertThat(inputTag(page, field))
                .contains("aria-invalid=\"true\"")
                .containsPattern("aria-describedby=\"[^\"]*input-error-" + field);
        String summary = element(page.body(), "ms-error-summary");
        assertThat(summary).contains("role=\"alert\"", "tabindex=\"-1\"");
        assertThat(listItems(summary, null)).containsExactly(expected);
        assertThat(summary).contains("href=\"#" + field + "\"");
        assertThat(count(page.body(), "class=\"ms-ferr\"")).isEqualTo(1);
        assertThat(inputTag(page, "password-new")).doesNotContain("value=");
        assertThat(inputTag(page, "password-confirm")).doesNotContain("value=");
        String rules = element(page.body(), "ms-pw-rules");
        if (badRule == null) {
            assertThat(rules).doesNotContain("ms-bad");
        } else {
            assertThat(rules).contains("data-rule=\"" + badRule + "\" class=\"ms-bad\"");
            assertThat(count(rules, "ms-bad\"")).isEqualTo(1);
        }
    }

    private static void assertProfileErrors(Page page, String lang, String firstNameError, String lastNameError) {
        assertDesignedPage(page, lang, "ms.profile.docTitle", "ms.profile.title");
        List<String> expected = new ArrayList<>();
        if (firstNameError != null) {
            expected.add(firstNameError);
            assertThat(text(element(page.body(), "input-error-firstName")))
                    .isEqualTo(firstNameError)
                    .doesNotContainPattern(ARABIC_INDIC_DIGIT);
            assertThat(inputTag(page, "firstName")).contains("aria-invalid=\"true\"");
        } else {
            assertThat(page.body()).doesNotContain("input-error-firstName");
        }
        if (lastNameError != null) {
            expected.add(lastNameError);
            assertThat(text(element(page.body(), "input-error-lastName")))
                    .isEqualTo(lastNameError)
                    .doesNotContainPattern(ARABIC_INDIC_DIGIT);
            assertThat(inputTag(page, "lastName")).contains("aria-invalid=\"true\"");
        } else {
            assertThat(page.body()).doesNotContain("input-error-lastName");
        }
        String summary = element(page.body(), "ms-error-summary");
        assertThat(text(summary)).startsWith(msg(lang, "ms.errorSummary"));
        assertThat(listItems(summary, null)).containsExactlyElementsOf(expected);
    }

    /**
     * AC-32: subject in the user's language, one language only, HTML + text parts, dir on html and the main
     * table, no image / stylesheet / import, and the action link (to Keycloak) as the only URL. Returns the link.
     */
    private static String assertEmail(JsonNode mail, String lang, String subjectKey) {
        String html = mail.get("HTML").asString();
        String textPart = mail.get("Text").asString();
        String dir = "ar".equals(lang) ? "rtl" : "ltr";
        assertThat(mail.get("Subject").asString()).isEqualTo(emailMsg(lang, subjectKey));
        assertThat(html).isNotBlank();
        assertThat(textPart).isNotBlank().doesNotContain("<");
        assertThat(html).contains("<html lang=\"" + lang + "\" dir=\"" + dir + "\">");
        assertThat(html).containsPattern("<table role=\"presentation\" dir=\"" + dir + "\"[^>]*max-width:600px");
        assertThat(html)
                .doesNotContainIgnoringCase("<img")
                .doesNotContainIgnoringCase("<link")
                .doesNotContainIgnoringCase("@import")
                .doesNotContainIgnoringCase("<script")
                .doesNotContainIgnoringCase("background-image")
                .doesNotContain("${");
        assertThat(text(html)).contains(emailMsg(lang, "ms.email.footer"));
        if ("ar".equals(lang)) {
            assertThat(text(html)).containsPattern(ARABIC);
            assertThat(html).contains("text-align:right");
            assertThat(unescape(html)).contains("font-family:'Noto Sans Arabic', Tahoma, Arial, sans-serif");
        } else {
            assertThat(text(html)).doesNotContainPattern(ARABIC);
            assertThat(textPart).doesNotContainPattern(ARABIC);
            assertThat(html).doesNotContain("text-align:right");
        }
        Set<String> htmlUrls = urls(unescape(html));
        Set<String> textUrls = urls(textPart);
        assertThat(htmlUrls).hasSize(1);
        assertThat(textUrls).isEqualTo(htmlUrls);
        String link = htmlUrls.iterator().next();
        assertThat(link).startsWith(keycloak.getAuthServerUrl()).contains("/login-actions/action-token?");
        return link;
    }

    private static void assertIds(Page page, List<String> ids) {
        for (String id : ids) {
            assertThat(page.body()).as("#" + id + " on " + page.url()).contains("id=\"" + id + "\"");
        }
    }

    private static void assertNoPatternFly(String body) {
        assertThat(body)
                .doesNotContainIgnoringCase("patternfly")
                .doesNotContainPattern("class=\"[^\"]*\\bpf-")
                .doesNotContain("login-pf")
                .doesNotContain("kc-content-wrapper")
                .doesNotContain("kc-header-wrapper")
                .doesNotContain("resources-common");
    }

    /** No inline script, no inline event handler, no inline style block (design 1.4). */
    private static void assertNoInlineScript(String body) {
        Matcher script =
                Pattern.compile("(?is)<script\\b([^>]*)>(.*?)</script>").matcher(body);
        while (script.find()) {
            if (script.group(1).contains("src=\"")) {
                assertThat(script.group(2))
                        .as("inline script: " + script.group())
                        .isBlank();
            } else {
                // Keycloak core (BrowserHistoryHelper), not the theme, injects this after a POST so that the
                // browser shows the page URL; it is the only inline script allowed
                assertThat(script.group(2).strip())
                        .as("inline script: " + script.group())
                        .matches("if \\(typeof history\\.replaceState === 'function'\\) \\{\\s*"
                                + "history\\.replaceState\\(\\{}, \"some title\", \""
                                + Pattern.quote(keycloak.getAuthServerUrl().replaceAll("/$", "") + "/realms/")
                                + "[^\"<>]*\"\\); }");
            }
        }
        assertThat(body).doesNotContainPattern("(?i)\\son[a-z]+\\s*=").doesNotContainIgnoringCase("<style");
        assertThat(body).doesNotContainPattern("(?i)javascript:");
    }

    /**
     * AC-5: every resource the page loads (src, form action, stylesheet, inline url()) is relative or on the
     * Keycloak host; plain navigation links may also go to the app (our clients' URLs), nowhere else.
     */
    private static void assertOnlyKeycloakResources(String body) {
        Matcher tag = TAG.matcher(body);
        while (tag.find()) {
            String name = tag.group(1).toLowerCase(Locale.ROOT);
            Matcher attribute = ATTRIBUTE.matcher(tag.group(2));
            while (attribute.find()) {
                String key = attribute.group(1).toLowerCase(Locale.ROOT);
                String value = unescape(attribute.group(2)).strip();
                boolean resource = RESOURCE_ATTRIBUTES.contains(key) || (key.equals("href") && !name.equals("a"));
                boolean link = key.equals("href") && name.equals("a");
                if (!resource && !link) {
                    continue;
                }
                Matcher absolute = ABSOLUTE.matcher(value);
                if (absolute.find()) {
                    String host = absolute.group(1);
                    if (resource) {
                        assertThat(host).as("<%s %s=\"%s\">", name, key, value).isEqualTo(keycloakOrigin);
                    } else {
                        assertThat(host)
                                .as("<a href=\"%s\">", value)
                                .isIn(keycloakOrigin, APP_ORIGIN.substring("http://".length()));
                    }
                } else if (resource && value.matches("(?i)^[a-z][a-z0-9+.-]*:.*")) {
                    assertThat(value).as("<%s %s=\"%s\">", name, key, value).startsWithIgnoringCase("data:");
                }
            }
        }
        Matcher cssUrl = CSS_URL.matcher(body);
        while (cssUrl.find()) {
            assertThat(cssUrl.group(1)).doesNotContainPattern("(?i)^(https?:)?//");
        }
    }

    /** No FreeMarker or message-key leak in what users see (design 6.1). */
    private static void assertNoRawKeys(String body) {
        String visible = text(body);
        assertThat(body).doesNotContain("${").doesNotContain("msg(");
        assertThat(visible)
                .doesNotContainPattern("\\b[a-z]+[A-Z][a-zA-Z]+Message\\b")
                .doesNotContainPattern("\\bms\\.[a-zA-Z]+\\.[a-zA-Z.]+")
                .doesNotContainPattern("\\berror-[a-z-]+\\b")
                .doesNotContainIgnoringCase("exception");
    }

    /** Visible text with the echoed values and per-session URLs gone (attributes are dropped by {@link #text}). */
    private static String visibleText(Page page) {
        return text(page.body());
    }

    /**
     * Keycloak formats numeric message arguments with the page locale: in {@code ar} its own messages carry
     * Arabic-Indic digits (e.g. 255 as U+0662 U+0665 U+0665) while the theme's texts use Latin digits. Error texts are compared
     * digit-system-insensitively; the inconsistency is a reported theme finding (F-007 CP5).
     */
    private static String withoutValue(String inputTag) {
        return inputTag.replaceAll(" value=\"[^\"]*\"", "");
    }

    private static String inputTag(Page page, String id) {
        Matcher input = Pattern.compile("<input\\b[^>]*\\sid=\"" + Pattern.quote(id) + "\"[^>]*>")
                .matcher(page.body());
        assertThat(input.find())
                .as("<input id=\"" + id + "\"> on " + page.url())
                .isTrue();
        return input.group();
    }

    private static String hiddenValue(Page page, String name) {
        return attribute(page.body(), "<input[^>]*name=\"" + Pattern.quote(name) + "\"[^>]*>", "value");
    }

    private static String attribute(String html, String tagRegex, String attribute) {
        Matcher tag = Pattern.compile(tagRegex).matcher(html);
        assertThat(tag.find()).as(tagRegex).isTrue();
        Matcher value = Pattern.compile("\\s" + attribute + "=\"([^\"]*)\"").matcher(tag.group());
        assertThat(value.find()).as(attribute + " in " + tag.group()).isTrue();
        return unescape(value.group(1));
    }

    /** Outer HTML of the element with {@code id} (nested elements of the same name are balanced). */
    private static String element(String html, String id) {
        Matcher start = Pattern.compile("<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*\\sid=\"" + Pattern.quote(id) + "\"[^>]*>")
                .matcher(html);
        assertThat(start.find()).as("element #" + id).isTrue();
        String name = start.group(1);
        Matcher tags = Pattern.compile("(?i)<(/?)" + name + "\\b[^>]*>").matcher(html);
        int depth = 0;
        tags.region(start.start(), html.length());
        while (tags.find()) {
            depth += tags.group(1).isEmpty() ? 1 : -1;
            if (depth == 0) {
                return html.substring(start.start(), tags.end());
            }
        }
        return start.group();
    }

    /** Text of each {@code <li>} of the list with class {@code listClass} (or of the first list in html). */
    private static List<String> listItems(String html, String listClass) {
        String list = html;
        if (listClass != null) {
            Matcher matcher = Pattern.compile(
                            "(?s)<(ol|ul) class=\"" + Pattern.quote(listClass) + "\"[^>]*>(.*?)</\\1>")
                    .matcher(html);
            assertThat(matcher.find()).as("list ." + listClass).isTrue();
            list = matcher.group(2);
        }
        List<String> items = new ArrayList<>();
        Matcher item = Pattern.compile("(?s)<li\\b[^>]*>(.*?)</li>").matcher(list);
        while (item.find()) {
            // elements hidden from everyone (e.g. the "(fait)" tick text before JS shows it) are not read
            items.add(text(item.group(1).replaceAll("(?s)<(\\w+)\\b[^>]*\\shidden\\b[^>]*>.*?</\\1>", "")));
        }
        return items;
    }

    private static Set<String> urls(String content) {
        Set<String> urls = new LinkedHashSet<>();
        Matcher url = Pattern.compile("https?://[^\\s\"'<>]+").matcher(content);
        while (url.find()) {
            urls.add(url.group());
        }
        return urls;
    }

    private static String between(String html, String from, String to) {
        int start = html.indexOf(from);
        assertThat(start).as(from).isNotNegative();
        int end = html.indexOf(to, start);
        assertThat(end).as(to).isGreaterThan(start);
        return html.substring(start + from.length(), end);
    }

    private static int count(String html, String needle) {
        int count = 0;
        for (int i = html.indexOf(needle); i >= 0; i = html.indexOf(needle, i + needle.length())) {
            count++;
        }
        return count;
    }

    /** What a user reads: no tags, scripts or URLs; entities decoded; whitespace collapsed. */
    private static String text(String html) {
        return unescape(html.replaceAll("(?is)<script[^>]*>.*?</script>", "")
                        .replaceAll("(?is)<style.*?</style>", "")
                        .replaceAll("(?s)<[^>]+>", " "))
                .replaceAll("https?://\\S+", "")
                .replaceAll("\\s+", " ")
                .strip();
    }

    private static String unescape(String html) {
        Matcher numeric = Pattern.compile("&#(x?)([0-9a-fA-F]+);").matcher(html);
        StringBuilder out = new StringBuilder();
        while (numeric.find()) {
            int code = Integer.parseInt(numeric.group(2), numeric.group(1).isEmpty() ? 10 : 16);
            numeric.appendReplacement(out, Matcher.quoteReplacement(new String(Character.toChars(code))));
        }
        numeric.appendTail(out);
        return out.toString()
                .replace("&nbsp;", " ")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&apos;", "'")
                .replace("&amp;", "&");
    }

    /** A theme login message formatted like Keycloak (MessageFormat, string arguments). */
    private static String msg(String lang, String key, Object... args) {
        return format(LOGIN_BUNDLES.get(lang), lang, key, args);
    }

    private static String emailMsg(String lang, String key, Object... args) {
        return format(EMAIL_BUNDLES.get(lang), lang, key, args);
    }

    private static String format(Properties bundle, String lang, String key, Object... args) {
        String pattern = bundle.getProperty(key);
        assertThat(pattern).as("theme key " + key + " (" + lang + ")").isNotNull();
        return new MessageFormat(pattern, Locale.forLanguageTag(lang))
                .format(args)
                .strip();
    }

    private static Properties bundle(String type, String lang) throws Exception {
        Properties properties = new Properties();
        String resource =
                "/" + MySchoolKeycloak.THEME_RESOURCE + "/" + type + "/messages/messages_" + lang + ".properties";
        try (InputStream in = KeycloakThemeIT.class.getResourceAsStream(resource)) {
            assertThat(in).as(resource).isNotNull();
            properties.load(new InputStreamReader(in, StandardCharsets.UTF_8));
        }
        return properties;
    }

    /** A number of the realm's password policy as committed in {@code myschool-realm.json}, e.g. length(10). */
    private static String policy(String name) throws Exception {
        try (InputStream in = KeycloakThemeIT.class.getResourceAsStream("/keycloak/myschool-realm.json")) {
            String policy = JSON.readTree(in).get("passwordPolicy").asString();
            Matcher value = Pattern.compile("\\b" + name + "\\((\\d+)\\)").matcher(policy);
            assertThat(value.find()).as(name + " in " + policy).isTrue();
            return value.group(1);
        }
    }

    private static Page loginAttempt(String lang, Map<String, String> credentials) throws Exception {
        KeycloakBrowser browser = browser();
        return browser.submit(browser.openLogin(Map.of("ui_locales", lang)), credentials);
    }

    private static Page requestReset(String email, String lang) throws Exception {
        KeycloakBrowser browser = browser();
        Page forgot = browser.forgotPassword(browser.openLogin(Map.of("ui_locales", lang)));
        return browser.submit(forgot, Map.of("username", email));
    }

    private static String actionLink(String email) throws InterruptedException {
        Matcher link =
                ACTION_LINK.matcher(message(waitForMail(email)).get("Text").asString());
        assertThat(link.find()).isTrue();
        return link.group(1).replace("&amp;", "&");
    }

    /** A fresh user with stored {@code locale}, optionally with first name + {@link #PASSWORD}; returns the e-mail. */
    private static String createUser(String locale, boolean withPassword, List<String> requiredActions)
            throws Exception {
        String email = "theme." + shortId() + "@example.tn";
        Map<String, Object> user = new LinkedHashMap<>();
        user.put("username", email);
        user.put("email", email);
        user.put("enabled", true);
        user.put("emailVerified", true);
        user.put("attributes", Map.of("locale", List.of(locale)));
        user.put("requiredActions", requiredActions);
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

    /** A browser whose Keycloak language cookie is {@code lang} (pages without a login flow use it). */
    private static KeycloakBrowser browserIn(String lang) throws Exception {
        KeycloakBrowser browser = browser();
        browser.switchLanguage(browser.openLogin(Map.of("ui_locales", lang)), lang);
        return browser;
    }

    private static KeycloakBrowser browser() {
        return new KeycloakBrowser(keycloak.getAuthServerUrl());
    }

    private static KeycloakUserAdminClient adapter() throws Exception {
        return new KeycloakUserAdminClient(admin());
    }

    private static String realmUrl() {
        return keycloak.getAuthServerUrl().replaceAll("/$", "") + "/realms/" + MySchoolKeycloak.REALM;
    }

    private static String absolute(String url) {
        return url.startsWith("/") ? "http://" + keycloakOrigin + url : url;
    }

    private static HttpResponse<String> get(String url) throws Exception {
        return HttpClient.newHttpClient()
                .send(
                        HttpRequest.newBuilder(URI.create(absolute(url))).GET().build(),
                        HttpResponse.BodyHandlers.ofString());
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

    private static JsonNode mailsTo(String to) {
        JsonNode messages = JSON.readTree(mailpitApi()
                        .get()
                        .uri("/api/v1/search?query={q}", "to:\"" + to + "\"")
                        .retrieve()
                        .body(String.class))
                .get("messages");
        return messages == null ? JSON.createArrayNode() : messages;
    }

    private static JsonNode waitForMail(String to) throws InterruptedException {
        for (int i = 0; i < 30; i++) {
            JsonNode messages = mailsTo(to);
            if (!messages.isEmpty()) {
                return messages.get(0);
            }
            Thread.sleep(500);
        }
        throw new AssertionError("no mail received for " + to);
    }

    /** Full Mailpit message (Subject, HTML, Text). */
    private static JsonNode message(JsonNode summary) {
        return JSON.readTree(mailpitApi()
                .get()
                .uri("/api/v1/message/{id}", summary.get("ID").asString())
                .retrieve()
                .body(String.class));
    }

    private static String shortId() {
        return UUID.randomUUID().toString().substring(0, 8);
    }
}
