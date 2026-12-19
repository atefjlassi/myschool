package com.myschool.identity.internal.keycloak;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.CookieStore;
import java.net.HttpCookie;
import java.net.URI;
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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * A cookie-keeping, non-redirect-following HTTP client that drives Keycloak's HTML pages like a browser
 * (F-007 CP0 spike, reused by the theme ITs). The page form is the first {@code <form action>}; language
 * links ({@code kc_locale}) are never followed as "proceed" links.
 */
final class KeycloakBrowser {

    static final String CALLBACK = "http://localhost:3000/auth/callback";

    private static final Pattern FORM_ACTION = Pattern.compile("<form[^>]*action=\"([^\"]+)\"");
    private static final Pattern PROCEED_LINK =
            Pattern.compile("href=\"([^\"]*login-actions/(?:action-token|required-action)(?:(?!kc_locale)[^\"])*)\"");
    private static final Pattern RESET_LINK = Pattern.compile("href=\"([^\"]*login-actions/reset-credentials[^\"]*)\"");

    private final String authServerUrl;
    private final HttpClient http = HttpClient.newBuilder()
            .cookieHandler(new CookieManager(new LocalhostCookieStore(), CookiePolicy.ACCEPT_ALL))
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    KeycloakBrowser(String authServerUrl) {
        this.authServerUrl = authServerUrl.replaceAll("/$", "");
    }

    record Page(int status, String url, String location, String body) {

        /** Text of the spike layout's {@code <div id="spike-<name>">}, HTML-unescaped; null when absent. */
        String spike(String name) {
            Matcher matcher = Pattern.compile("(?s)<div id=\"spike-" + Pattern.quote(name) + "\"[^>]*>(.*?)</div>")
                    .matcher(body);
            return matcher.find() ? unescape(matcher.group(1)) : null;
        }

        boolean hasForm() {
            return status == 200 && FORM_ACTION.matcher(body).find();
        }
    }

    Page open(String url) throws Exception {
        String absolute = absolute(url.replace("&amp;", "&"));
        HttpResponse<String> response = http.send(
                HttpRequest.newBuilder(URI.create(absolute)).GET().build(), HttpResponse.BodyHandlers.ofString());
        return page(absolute, response);
    }

    /** Authorization request of {@code myschool-web} (PKCE) with extra parameters such as {@code ui_locales}. */
    Page openLogin(Map<String, String> extra) throws Exception {
        return follow(open(authorizeUrl(extra)));
    }

    /** Follows redirects that stay inside Keycloak. */
    Page follow(Page page) throws Exception {
        Page current = page;
        for (int i = 0;
                i < 10 && current.location() != null && current.location().contains("/realms/");
                i++) {
            current = open(current.location());
        }
        return current;
    }

    /** Follows Keycloak redirects and "proceed" info links until a page with a form. */
    Page proceedUntilForm(Page page) throws Exception {
        Page current = follow(page);
        for (int i = 0; i < 10 && !current.hasForm(); i++) {
            Matcher proceed = PROCEED_LINK.matcher(current.body());
            if (!proceed.find()) {
                return current;
            }
            current = follow(open(proceed.group(1)));
        }
        return current;
    }

    /** Posts {@code fields} to the page's first form; follows redirects inside Keycloak. */
    Page submit(Page page, Map<String, String> fields) throws Exception {
        Matcher action = FORM_ACTION.matcher(page.body());
        assertThat(action.find()).as("form on " + page.url()).isTrue();
        String url = absolute(action.group(1).replace("&amp;", "&"));
        HttpResponse<String> response = http.send(
                HttpRequest.newBuilder(URI.create(url))
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .POST(HttpRequest.BodyPublishers.ofString(form(fields)))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        return follow(page(url, response));
    }

    /** Clicks the page's language link to {@code language} ({@code kc_locale}). */
    Page switchLanguage(Page page, String language) throws Exception {
        Matcher link = Pattern.compile("href=\"([^\"]*[?&](?:amp;)?kc_locale=" + language + "[^\"]*)\"")
                .matcher(page.body());
        assertThat(link.find()).as("language link to " + language).isTrue();
        return follow(open(link.group(1)));
    }

    /** Clicks "forgot password" on a login page. */
    Page forgotPassword(Page loginPage) throws Exception {
        Matcher reset = RESET_LINK.matcher(loginPage.body());
        assertThat(reset.find()).as("forgot password link").isTrue();
        return follow(open(reset.group(1)));
    }

    String authorizeUrl(Map<String, String> extra) throws Exception {
        Map<String, String> parameters = new LinkedHashMap<>();
        parameters.put("client_id", "myschool-web");
        parameters.put("response_type", "code");
        parameters.put("scope", "openid profile email");
        parameters.put("redirect_uri", CALLBACK);
        parameters.put("state", randomUrlSafe(16));
        parameters.put("nonce", randomUrlSafe(16));
        parameters.put("code_challenge", challenge(randomUrlSafe(48)));
        parameters.put("code_challenge_method", "S256");
        parameters.putAll(extra);
        return authServerUrl + "/realms/" + MySchoolKeycloak.REALM + "/protocol/openid-connect/auth?"
                + form(parameters);
    }

    static Map<String, String> credentials(String username, String password) {
        return Map.of("username", username, "password", password, "credentialId", "");
    }

    static String form(Map<String, String> parameters) {
        return parameters.entrySet().stream()
                .map(e -> URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8) + "="
                        + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
                .collect(Collectors.joining("&"));
    }

    static String unescape(String html) {
        return html.replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&#039;", "'")
                .replace("&amp;", "&")
                .strip();
    }

    static String randomUrlSafe(int bytes) {
        byte[] random = new byte[bytes];
        new SecureRandom().nextBytes(random);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(random);
    }

    private static String challenge(String verifier) throws Exception {
        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(
                        MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
    }

    private Page page(String url, HttpResponse<String> response) {
        return new Page(
                response.statusCode(),
                url,
                response.headers().firstValue("Location").map(this::absolute).orElse(null),
                response.body());
    }

    private String absolute(String url) {
        return url.startsWith("/") ? authServerUrl + url : url;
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
