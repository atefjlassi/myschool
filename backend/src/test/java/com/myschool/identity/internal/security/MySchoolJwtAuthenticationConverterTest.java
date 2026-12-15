package com.myschool.identity.internal.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

class MySchoolJwtAuthenticationConverterTest {

    private final MySchoolJwtAuthenticationConverter converter = new MySchoolJwtAuthenticationConverter();

    // AC-9: PLATFORM_ADMIN comes from the Keycloak realm role
    @Test
    void convert_realmRolePlatformAdmin_grantsRolePlatformAdmin() {
        Jwt jwt = jwt(b -> b.claim("realm_access", Map.of("roles", List.of("PLATFORM_ADMIN"))));

        assertThat(converter.convert(jwt).getAuthorities())
                .extracting(GrantedAuthority::getAuthority)
                .containsExactly("ROLE_PLATFORM_ADMIN");
    }

    // AC-9: membership roles never come from the token
    @Test
    void convert_noRealmRole_hasNoAuthorities() {
        Jwt jwt = jwt(b -> b.claim("realm_access", Map.of("roles", List.of("OWNER", "default-roles-myschool"))));

        assertThat(converter.convert(jwt).getAuthorities()).isEmpty();
        assertThat(converter.convert(jwt).getName()).isEqualTo("sub-1");
    }

    // AC-1: the tenant comes only from the tenant_id claim
    @Test
    void tenantClaim_validUuid_returnsIt() {
        UUID tenant = UUID.randomUUID();

        assertThat(MySchoolJwtAuthenticationConverter.tenantClaim(jwt(b -> b.claim("tenant_id", tenant.toString()))))
                .contains(tenant);
    }

    @Test
    void tenantClaim_malformedOrAbsent_isEmpty() {
        assertThat(MySchoolJwtAuthenticationConverter.tenantClaim(jwt(b -> b.claim("tenant_id", "1-1-1-1-1"))))
                .isEmpty();
        assertThat(MySchoolJwtAuthenticationConverter.tenantClaim(jwt(b -> b.claim("tenant_id", 42))))
                .isEmpty();
        assertThat(MySchoolJwtAuthenticationConverter.tenantClaim(jwt(b -> {}))).isEmpty();
    }

    // the Hibernate sentinels (no tenant / root) can never be claimed as a tenant
    @Test
    void tenantClaim_tenantSentinels_isEmpty() {
        assertThat(MySchoolJwtAuthenticationConverter.tenantClaim(
                        jwt(b -> b.claim("tenant_id", "00000000-0000-0000-0000-000000000000"))))
                .isEmpty();
        assertThat(MySchoolJwtAuthenticationConverter.tenantClaim(
                        jwt(b -> b.claim("tenant_id", "ffffffff-ffff-ffff-ffff-ffffffffffff"))))
                .isEmpty();
        assertThat(MySchoolJwtAuthenticationConverter.tenantClaim(
                        jwt(b -> b.claim("tenant_id", "FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF"))))
                .isEmpty();
    }

    private static Jwt jwt(Consumer<Jwt.Builder> customizer) {
        Jwt.Builder builder = Jwt.withTokenValue("token").header("alg", "RS256").subject("sub-1");
        customizer.accept(builder);
        return builder.build();
    }
}
