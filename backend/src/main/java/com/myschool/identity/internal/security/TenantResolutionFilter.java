package com.myschool.identity.internal.security;

import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.logging.LogSafe;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.tenant.TenantScope;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ProblemCodes;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Resolves user and tenant after bearer authentication, before authorization (F-002 design 5.2):
 *
 * <ol>
 *   <li>JIT-provisions the user and binds {@code TenantScope(userId, null)} so {@code app.user_id}
 *       is set for the membership lookup (self-read policy);
 *   <li>if the {@code tenant_id} claim has active memberships, binds the tenant and replaces the
 *       authentication with {@code ROLE_<role>} authorities (+ {@code ROLE_PLATFORM_ADMIN});
 *   <li>on tenant-required paths, answers {@code 403 tenant.missing} / {@code tenant.forbidden}
 *       (also for {@code PLATFORM_ADMIN}: no implicit bypass), {@code organization.archived} (an
 *       archived organization is never the active tenant) and, for writes, {@code
 *       organization.suspended} (F-004 AC-8/AC-9; status cached 30 s);
 *   <li>always clears the scope at the end of the request.
 * </ol>
 *
 * Not a Spring bean on purpose (it would also be registered as a servlet filter).
 */
@Slf4j
@RequiredArgsConstructor
public class TenantResolutionFilter extends OncePerRequestFilter {

    /** Read-only {@code POST}s of tenant endpoints, still allowed while SUSPENDED (none yet). */
    static final Set<String> READ_ONLY_POSTS = Set.of();

    private static final Set<String> READ_METHODS = Set.of("GET", "HEAD", "OPTIONS");

    private final UserProvisioner userProvisioner;
    private final MembershipAuthorities membershipAuthorities;
    private final OrganizationApi organizationApi;

    /** Result of the resolution: the principal and the status of the claimed tenant, if a member. */
    private record Resolution(CurrentUser user, @Nullable OrganizationStatus tenantStatus) {}

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!(authentication instanceof JwtAuthenticationToken jwtAuthentication)) {
            chain.doFilter(request, response);
            return;
        }
        try {
            Resolution resolution;
            try {
                resolution = resolve(jwtAuthentication);
            } catch (RuntimeException e) {
                log.error("Tenant resolution failed: {}", e.getClass().getName(), LogSafe.sanitize(e));
                ApiProblem.write(request, response, HttpStatus.INTERNAL_SERVER_ERROR, ProblemCodes.SERVER_ERROR);
                return;
            }
            String rejection = rejection(request, jwtAuthentication, resolution);
            if (rejection != null) {
                ApiProblem.write(request, response, HttpStatus.FORBIDDEN, rejection);
                return;
            }
            chain.doFilter(request, response);
        } finally {
            TenantContextHolder.clear();
        }
    }

    /**
     * Code of the 403 for tenant-required paths, or null: no active tenant ({@code tenant.missing} /
     * {@code tenant.forbidden}, or {@code organization.archived} when the claimed organization is
     * archived, F-004 AC-9), or a write on a suspended organization ({@code organization.suspended},
     * AC-8; reads continue).
     */
    private static @Nullable String rejection(
            HttpServletRequest request, JwtAuthenticationToken jwtAuthentication, Resolution resolution) {
        if (PathClass.of(request) != PathClass.TENANT_REQUIRED) {
            return null;
        }
        if (resolution.tenantStatus() == OrganizationStatus.ARCHIVED) {
            return ProblemCodes.ORGANIZATION_ARCHIVED;
        }
        if (resolution.user().tenantId() == null) {
            return MySchoolJwtAuthenticationConverter.tenantClaim(jwtAuthentication.getToken())
                            .isPresent()
                    ? ProblemCodes.TENANT_FORBIDDEN
                    : ProblemCodes.TENANT_MISSING;
        }
        if (resolution.tenantStatus() == OrganizationStatus.SUSPENDED && isWrite(request)) {
            return ProblemCodes.ORGANIZATION_SUSPENDED;
        }
        return null;
    }

    private static boolean isWrite(HttpServletRequest request) {
        String method = request.getMethod();
        if (READ_METHODS.contains(method)) {
            return false;
        }
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return !("POST".equals(method) && READ_ONLY_POSTS.contains(path));
    }

    private Resolution resolve(JwtAuthenticationToken jwtAuthentication) {
        Jwt jwt = jwtAuthentication.getToken();
        boolean platformAdmin = MySchoolJwtAuthenticationConverter.isPlatformAdmin(jwt);
        UUID userId = userProvisioner.ensureUser(jwt);
        TenantContextHolder.bind(TenantScope.user(userId));

        Optional<UUID> claimTenant = MySchoolJwtAuthenticationConverter.tenantClaim(jwt);
        Set<AccessGrant> grants = claimTenant
                .map(tenantId -> membershipAuthorities.load(userId, tenantId))
                .orElse(Set.of());
        // Status only for members: a non-member learns nothing about the organization.
        OrganizationStatus tenantStatus = grants.isEmpty()
                ? null
                : organizationApi.findStatus(claimTenant.orElseThrow()).orElse(null);
        if (tenantStatus == OrganizationStatus.ARCHIVED) {
            grants = Set.of(); // an archived organization is never the active tenant (AC-9)
        }
        UUID activeTenant = grants.isEmpty() ? null : claimTenant.orElseThrow();
        if (activeTenant != null) {
            TenantContextHolder.bind(TenantScope.tenant(userId, activeTenant));
        }

        CurrentUser currentUser = new CurrentUser(userId, jwt.getSubject(), activeTenant, grants, platformAdmin);
        List<GrantedAuthority> authorities = new ArrayList<>();
        currentUser.roles().forEach(role -> authorities.add(new SimpleGrantedAuthority(role.authority())));
        if (platformAdmin) {
            authorities.add(new SimpleGrantedAuthority(TenantContext.PLATFORM_ADMIN_AUTHORITY));
        }
        CurrentUserAuthentication resolved = new CurrentUserAuthentication(currentUser, jwt, authorities);
        resolved.setDetails(jwtAuthentication.getDetails());
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(resolved);
        SecurityContextHolder.setContext(context);
        return new Resolution(currentUser, tenantStatus);
    }

    /** Path classes of F-002 design section 5.1 (fail closed: unknown API paths require a tenant). */
    enum PathClass {
        PUBLIC,
        TENANT_OPTIONAL,
        PLATFORM,
        TENANT_REQUIRED,
        OTHER;

        static PathClass of(HttpServletRequest request) {
            String path =
                    request.getRequestURI().substring(request.getContextPath().length());
            if (path.startsWith("/api/v1/system/") || path.startsWith("/actuator/")) {
                return PUBLIC;
            }
            if (path.equals("/api/v1/me") || path.startsWith("/api/v1/me/")) {
                return TENANT_OPTIONAL;
            }
            if (path.startsWith("/api/v1/invitations/")) {
                return TENANT_OPTIONAL;
            }
            if (path.startsWith("/api/v1/platform/")) {
                return PLATFORM;
            }
            if (path.startsWith("/api/v1/")) {
                return TENANT_REQUIRED;
            }
            return OTHER;
        }
    }
}
