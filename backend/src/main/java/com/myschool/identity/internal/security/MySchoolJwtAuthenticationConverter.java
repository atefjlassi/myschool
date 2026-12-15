package com.myschool.identity.internal.security;

import com.myschool.shared.tenant.TenantContext;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Pure JWT to authentication conversion (no DB). Only {@code PLATFORM_ADMIN} is derived from the
 * token ({@code realm_access.roles}); membership roles are added later by {@code
 * TenantResolutionFilter}.
 */
public class MySchoolJwtAuthenticationConverter implements Converter<Jwt, AbstractAuthenticationToken> {

    public static final String TENANT_CLAIM = "tenant_id";
    public static final String PLATFORM_ADMIN_ROLE = "PLATFORM_ADMIN";

    private static final Pattern CANONICAL_UUID =
            Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

    @Override
    public AbstractAuthenticationToken convert(Jwt jwt) {
        List<GrantedAuthority> authorities = isPlatformAdmin(jwt)
                ? List.of(new SimpleGrantedAuthority(TenantContext.PLATFORM_ADMIN_AUTHORITY))
                : List.of();
        return new JwtAuthenticationToken(jwt, authorities, jwt.getSubject());
    }

    /**
     * The {@code tenant_id} claim as UUID; absent, malformed or a Hibernate tenant sentinel ({@link
     * TenantContext#NO_TENANT}, {@link TenantContext#ROOT}) is treated as absent.
     */
    public static Optional<UUID> tenantClaim(Jwt jwt) {
        Object value = jwt.getClaims().get(TENANT_CLAIM);
        if (value instanceof String text && CANONICAL_UUID.matcher(text).matches()) {
            UUID tenant = UUID.fromString(text);
            if (!TenantContext.NO_TENANT.equals(tenant) && !TenantContext.ROOT.equals(tenant)) {
                return Optional.of(tenant);
            }
        }
        return Optional.empty();
    }

    public static boolean isPlatformAdmin(Jwt jwt) {
        Object realmAccess = jwt.getClaims().get("realm_access");
        return realmAccess instanceof Map<?, ?> access
                && access.get("roles") instanceof Collection<?> roles
                && roles.contains(PLATFORM_ADMIN_ROLE);
    }
}
