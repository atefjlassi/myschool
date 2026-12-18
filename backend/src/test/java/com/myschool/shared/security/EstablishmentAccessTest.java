package com.myschool.shared.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

/** F-101 AC-10 / ADR-0014: the establishment-scope check and its fail-closed behaviour. */
class EstablishmentAccessTest {

    private static final UUID E1 = UUID.randomUUID();
    private static final UUID E2 = UUID.randomUUID();

    private final EstablishmentAccess access = new EstablishmentAccess();

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    // AC-10: an organization-wide grant (null establishment) covers every establishment
    @Test
    void can_nullScopeGrant_everyEstablishment() {
        authenticate(new AccessGrant(Role.OWNER, null));

        assertThat(access.can(E1, "OWNER", "DIRECTOR")).isTrue();
        assertThat(access.can(E2, "OWNER")).isTrue();
        assertThat(access.scope("OWNER", "DIRECTOR")).isEqualTo(EstablishmentScope.ALL);
    }

    // AC-10: a DIRECTOR of E1 reaches E1 only
    @Test
    void can_scopedDirector_exactMatchOnly() {
        authenticate(new AccessGrant(Role.DIRECTOR, E1));

        assertThat(access.can(E1, "OWNER", "DIRECTOR")).isTrue();
        assertThat(access.can(E2, "OWNER", "DIRECTOR")).isFalse();
        assertThat(access.scope("OWNER", "DIRECTOR")).isEqualTo(new EstablishmentScope.Only(Set.of(E1)));
        assertThat(access.scope("OWNER", "DIRECTOR").includes(E2)).isFalse();
    }

    // AC-10: a role outside the requested ones never passes (owner-only operations)
    @Test
    void can_wrongRole_false() {
        authenticate(new AccessGrant(Role.DIRECTOR, null), new AccessGrant(Role.TEACHER, E1));

        assertThat(access.can(E1, "OWNER")).isFalse();
        assertThat(access.hasAnyRole("OWNER")).isFalse();
        assertThat(access.hasAnyRole("OWNER", "DIRECTOR")).isTrue();
        assertThat(access.scope("SECRETARY")).isEqualTo(EstablishmentScope.NONE);
    }

    // ADR-0014: fails closed for a principal that is not AccessGrants, no authentication, or a null id
    @Test
    void can_nonAccessGrantsPrincipal_false() {
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken("user", null, "ROLE_OWNER"));

        assertThat(access.can(E1, "OWNER")).isFalse();
        assertThat(access.scope("OWNER")).isEqualTo(EstablishmentScope.NONE);

        SecurityContextHolder.clearContext();
        assertThat(access.can(E1, "OWNER")).isFalse();

        authenticate(new AccessGrant(Role.OWNER, null));
        assertThat(access.can(null, "OWNER")).isFalse();
    }

    private static void authenticate(AccessGrant... grants) {
        AccessGrants principal = () -> Set.of(grants);
        TestingAuthenticationToken authentication = new TestingAuthenticationToken(principal, null);
        authentication.setAuthenticated(true);
        SecurityContextHolder.getContext().setAuthentication(authentication);
    }
}
