package com.myschool.shared.security;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * Establishment-scope check (ADR-0014, F-101 design 4), bean {@code establishmentAccess} for SpEL:
 *
 * <pre>{@code @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")}</pre>
 *
 * Reads the grants of the current principal ({@link AccessGrants}); fails closed (false / no
 * establishment) for any other principal. Existence of the establishment is not checked here: the
 * tenant-filtered lookup answers 404.
 */
@Component("establishmentAccess")
public class EstablishmentAccess {

    /**
     * True if some grant has one of {@code roles} and covers {@code establishmentId} (organization-wide
     * or that establishment). A null id is never accessible.
     */
    public boolean can(@Nullable UUID establishmentId, String... roles) {
        if (establishmentId == null) {
            return false;
        }
        Set<Role> wanted = roles(roles);
        return grants().stream().anyMatch(grant -> wanted.contains(grant.role()) && grant.covers(establishmentId));
    }

    /** True if the caller holds one of {@code roles} for at least one establishment or organization-wide. */
    public boolean hasAnyRole(String... roles) {
        Set<Role> wanted = roles(roles);
        return grants().stream().anyMatch(grant -> wanted.contains(grant.role()));
    }

    /** Establishments the caller may access with one of {@code roles}. */
    public EstablishmentScope scope(String... roles) {
        Set<Role> wanted = roles(roles);
        Set<UUID> ids = new HashSet<>();
        for (AccessGrant grant : grants()) {
            if (!wanted.contains(grant.role())) {
                continue;
            }
            if (grant.establishmentId() == null) {
                return EstablishmentScope.ALL;
            }
            ids.add(grant.establishmentId());
        }
        return ids.isEmpty() ? EstablishmentScope.NONE : new EstablishmentScope.Only(ids);
    }

    /** The current caller's grants in the active tenant (empty for any other principal). */
    public Set<AccessGrant> currentGrants() {
        return grants();
    }

    private static Set<AccessGrant> grants() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null
                || !authentication.isAuthenticated()
                || !(authentication.getPrincipal() instanceof AccessGrants principal)) {
            return Set.of();
        }
        Set<AccessGrant> grants = principal.grants();
        return grants == null ? Set.of() : grants;
    }

    private static Set<Role> roles(String... roles) {
        return Arrays.stream(roles).map(Role::valueOf).collect(Collectors.toUnmodifiableSet());
    }
}
