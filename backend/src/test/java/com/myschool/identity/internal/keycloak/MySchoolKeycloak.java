package com.myschool.identity.internal.keycloak;

import dasniko.testcontainers.keycloak.KeycloakContainer;
import java.time.Duration;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.MountableFile;

/**
 * The only way integration tests start Keycloak (F-007 design 6.1, ADR-0015): the docker compose image,
 * the committed realm + users files and the {@code myschool} login/e-mail theme, all copied from {@code
 * docker/keycloak} (test resources, unfiltered). Without the theme, Keycloak silently falls back to its
 * built-in theme and the tests would stop testing the pages users see.
 */
public final class MySchoolKeycloak {

    public static final String IMAGE = "quay.io/keycloak/keycloak:26.8.2";
    public static final String MAILPIT_IMAGE = "axllent/mailpit:v1.34";
    public static final String REALM = "myschool";
    public static final String WEB_SECRET = "it-web-secret";
    public static final String BACKEND_SECRET = "it-backend-secret";
    public static final String MAIL_FROM = "no-reply@myschool.local";
    /** Where docker compose mounts the theme (read-only). */
    public static final String THEME_PATH = "/opt/keycloak/themes/myschool";

    static final String THEME_RESOURCE = "keycloak/themes/myschool";

    private MySchoolKeycloak() {}

    /** Keycloak with realm, users, theme and the realm's SMTP placeholders pointing at {@code mailpit:1025}. */
    public static KeycloakContainer create() {
        return new KeycloakContainer(IMAGE)
                .withRealmImportFiles("/keycloak/myschool-realm.json", "/keycloak/myschool-users-0.json")
                .withCopyToContainer(MountableFile.forClasspathResource(THEME_RESOURCE), THEME_PATH)
                .withEnv("MYSCHOOL_WEB_CLIENT_SECRET", WEB_SECRET)
                .withEnv("MYSCHOOL_BACKEND_CLIENT_SECRET", BACKEND_SECRET)
                // F-004: realm smtpServer placeholders (same names as docker compose)
                .withEnv("KC_SMTP_HOST", "mailpit")
                .withEnv("KC_SMTP_PORT", "1025")
                .withEnv("KC_SMTP_STARTTLS", "false")
                .withEnv("KC_SMTP_AUTH", "false")
                .withEnv("KC_SMTP_USER", "")
                .withEnv("KC_SMTP_PASSWORD", "")
                .withEnv("MAIL_FROM", MAIL_FROM)
                .withStartupTimeout(Duration.ofMinutes(5));
    }

    /** {@link #create()} on {@code network}, where a {@link #mailpit(Network)} container receives the mail. */
    public static KeycloakContainer create(Network network) {
        return create().withNetwork(network);
    }

    /** Mailpit reachable as {@code mailpit:1025} from Keycloak; API on the mapped port 8025. */
    public static GenericContainer<?> mailpit(Network network) {
        return new GenericContainer<>(MAILPIT_IMAGE)
                .withNetwork(network)
                .withNetworkAliases("mailpit")
                .withExposedPorts(1025, 8025)
                .waitingFor(Wait.forHttp("/livez").forPort(8025));
    }
}
