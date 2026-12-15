package com.myschool.identity.internal.security;

import java.time.Duration;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtAudienceValidator;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;

/**
 * Access-token validation rules (AC-7): {@code iss}, {@code aud} contains {@code myschool-api},
 * {@code exp}/{@code nbf} with 60 s clock skew, non-blank {@code sub} (the user identity). Signature (RS256, JWKS) is checked by the decoder.
 * Shared by the production decoder and the test decoder, so tests exercise the same rules.
 */
public final class JwtValidation {

    public static final Duration CLOCK_SKEW = Duration.ofSeconds(60);

    private JwtValidation() {}

    public static OAuth2TokenValidator<Jwt> validator(String issuer, String audience) {
        return new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(CLOCK_SKEW),
                new JwtIssuerValidator(issuer),
                new JwtAudienceValidator(audience),
                new JwtClaimValidator<String>(JwtClaimNames.SUB, sub -> sub != null && !sub.isBlank()));
    }
}
