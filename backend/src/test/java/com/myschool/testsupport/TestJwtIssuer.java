package com.myschool.testsupport;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Signs real RS256 access tokens shaped like Keycloak's (issuer, audience {@code myschool-api},
 * {@code tenant_id}, {@code realm_access.roles}), so integration tests exercise the real decoder
 * validators, converter, tenant filter and 401 paths.
 */
public class TestJwtIssuer {

    public static final String ISSUER = "http://keycloak.test/realms/myschool";
    public static final String AUDIENCE = "myschool-api";

    private static final KeyPair KEYS = generate();
    private static final KeyPair OTHER_KEYS = generate();

    public RSAPublicKey publicKey() {
        return (RSAPublicKey) KEYS.getPublic();
    }

    /** Token for a fixture user; {@code tenantId} null = no {@code tenant_id} claim. */
    public String token(TenantFixture.TestUser user, UUID tenantId) {
        return token(claims -> {
            claims.subject(user.sub())
                    .claim("email", user.email())
                    .claim("email_verified", true)
                    .claim("name", user.displayName())
                    .claim("preferred_username", user.email());
            if (tenantId != null) {
                claims.claim("tenant_id", tenantId.toString());
            }
            if (user.platformAdmin()) {
                claims.claim("realm_access", Map.of("roles", List.of("default-roles-myschool", "PLATFORM_ADMIN")));
            }
        });
    }

    /** Valid token (issuer, audience, 5 min) customised by {@code customizer}. */
    public String token(Consumer<JWTClaimsSet.Builder> customizer) {
        return sign(KEYS, defaults(customizer));
    }

    /** Same claims, signed by a key the decoder does not trust. */
    public String tokenSignedByUnknownKey(Consumer<JWTClaimsSet.Builder> customizer) {
        return sign(OTHER_KEYS, defaults(customizer));
    }

    private static JWTClaimsSet defaults(Consumer<JWTClaimsSet.Builder> customizer) {
        Instant now = Instant.now();
        JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder()
                .issuer(ISSUER)
                .audience(List.of(AUDIENCE, "account"))
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plus(Duration.ofMinutes(5))))
                .jwtID(UUID.randomUUID().toString())
                .claim("azp", "myschool-web")
                .claim("typ", "Bearer");
        customizer.accept(claims);
        return claims.build();
    }

    private static String sign(KeyPair keys, JWTClaimsSet claims) {
        try {
            SignedJWT jwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.RS256)
                            .type(JOSEObjectType.JWT)
                            .keyID("test")
                            .build(),
                    claims);
            jwt.sign(new RSASSASigner((RSAPrivateKey) keys.getPrivate()));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    private static KeyPair generate() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            return generator.generateKeyPair();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
