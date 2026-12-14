package com.myschool.identity.internal.domain;

/**
 * Membership roles (ADR-0003). {@code OWNER} is organization-wide; the others are usually
 * establishment-scoped (enforced from F-101). {@code PLATFORM_ADMIN} is not a membership role: it is
 * the Keycloak realm role.
 */
public enum Role {
    OWNER,
    DIRECTOR,
    SECRETARY,
    ACCOUNTANT,
    TEACHER,
    PARENT,
    STUDENT;

    /** Spring Security authority, e.g. {@code ROLE_OWNER} for {@code hasRole('OWNER')}. */
    public String authority() {
        return "ROLE_" + name();
    }
}
