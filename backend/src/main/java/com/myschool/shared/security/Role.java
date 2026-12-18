package com.myschool.shared.security;

/**
 * Membership roles (ADR-0003). {@code OWNER} is organization-wide; the others are usually
 * establishment-scoped (checked by {@link EstablishmentAccess}, F-101 / ADR-0014). {@code PLATFORM_ADMIN} is not a membership role: it is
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

    /**
     * ADR-0013 staff/family classification. Exhaustive switch without {@code default}: a new role does not
     * compile until it is classified. Must match the SQL {@code membership_role_is_staff} (RoleClassificationIT).
     *
     * @return true for staff roles ({@code OWNER, DIRECTOR, SECRETARY, ACCOUNTANT, TEACHER}), false for
     *     family roles ({@code PARENT, STUDENT})
     */
    public boolean isStaff() {
        return switch (this) {
            case OWNER, DIRECTOR, SECRETARY, ACCOUNTANT, TEACHER -> true;
            case PARENT, STUDENT -> false;
        };
    }

    /** Spring Security authority, e.g. {@code ROLE_OWNER} for {@code hasRole('OWNER')}. */
    public String authority() {
        return "ROLE_" + name();
    }
}
