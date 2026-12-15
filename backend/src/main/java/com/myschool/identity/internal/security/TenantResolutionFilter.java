package com.myschool.identity.internal.security;

import com.myschool.identity.internal.domain.Grant;
import com.myschool.shared.logging.LogSafe;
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
 *       (also for {@code PLATFORM_ADMIN}: no implicit bypass);
 *   <li>always clears the scope at the end of the request.
 * </ol>
 *
 * Not a Spring bean on purpose (it would also be registered as a servlet filter).
 */
@Slf4j
@RequiredArgsConstructor
public class TenantResolutionFilter extends OncePerRequestFilter {

    private final UserProvisioner userProvisioner;
    private final MembershipAuthorities membershipAuthorities;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!(authentication instanceof JwtAuthenticationToken jwtAuthentication)) {
            chain.doFilter(request, response);
            return;
        }
        try {
            CurrentUser currentUser;
            try {
                currentUser = resolve(jwtAuthentication);
            } catch (RuntimeException e) {
                log.error("Tenant resolution failed: {}", e.getClass().getName(), LogSafe.sanitize(e));
                ApiProblem.write(request, response, HttpStatus.INTERNAL_SERVER_ERROR, ProblemCodes.SERVER_ERROR);
                return;
            }
            if (PathClass.of(request) == PathClass.TENANT_REQUIRED && currentUser.tenantId() == null) {
                String code = MySchoolJwtAuthenticationConverter.tenantClaim(jwtAuthentication.getToken())
                                .isPresent()
                        ? ProblemCodes.TENANT_FORBIDDEN
                        : ProblemCodes.TENANT_MISSING;
                ApiProblem.write(request, response, HttpStatus.FORBIDDEN, code);
                return;
            }
            chain.doFilter(request, response);
        } finally {
            TenantContextHolder.clear();
        }
    }

    private CurrentUser resolve(JwtAuthenticationToken jwtAuthentication) {
        Jwt jwt = jwtAuthentication.getToken();
        boolean platformAdmin = MySchoolJwtAuthenticationConverter.isPlatformAdmin(jwt);
        UUID userId = userProvisioner.ensureUser(jwt);
        TenantContextHolder.bind(TenantScope.user(userId));

        Optional<UUID> claimTenant = MySchoolJwtAuthenticationConverter.tenantClaim(jwt);
        Set<Grant> grants = claimTenant
                .map(tenantId -> membershipAuthorities.load(userId, tenantId))
                .orElse(Set.of());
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
        return currentUser;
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
