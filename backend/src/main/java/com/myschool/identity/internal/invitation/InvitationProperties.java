package com.myschool.identity.internal.invitation;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code myschool.invitation.*} (F-004 design 12).
 *
 * @param validity link validity from creation / last resend ({@code P7D})
 * @param accountEmailLifespan Keycloak execute-actions link lifespan ({@code PT24H})
 * @param accountEmailCooldown min. delay between two account-setup emails per invitation ({@code PT5M})
 * @param keycloakClientId client whose redirect URIs validate the execute-actions redirect
 * @param publicRateLimitPerMinute global budget of public invitation operations per instance
 */
@ConfigurationProperties("myschool.invitation")
public record InvitationProperties(
        Duration validity,
        Duration accountEmailLifespan,
        Duration accountEmailCooldown,
        String keycloakClientId,
        int publicRateLimitPerMinute) {}
