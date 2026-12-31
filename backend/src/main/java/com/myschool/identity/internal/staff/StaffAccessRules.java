package com.myschool.identity.internal.staff;

import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import java.util.Collection;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Who may give, and see, which staff access (F-107 "Who can do what", ADR-0028 §4). The only place where these
 * rights are written: invite, resend, revoke, accept, add, change, remove and stop all ask it, for the old and
 * the new access. A null place means all the schools.
 */
public final class StaffAccessRules {

    /** Roles a school gives itself. {@code OWNER} comes from the platform console, {@code TEACHER} with F-111. */
    private static final Set<Role> MANAGED = Set.of(Role.DIRECTOR, Role.SECRETARY, Role.ACCOUNTANT);

    private StaffAccessRules() {}

    public static boolean isManaged(Role role) {
        return MANAGED.contains(role);
    }

    /** May somebody with the grants {@code caller} give, change or stop {@code role} in this place? */
    public static boolean mayGive(Collection<AccessGrant> caller, Role role, @Nullable UUID establishmentId) {
        if (!isManaged(role)) {
            return false;
        }
        if (isOwner(caller)) {
            return true;
        }
        return role != Role.DIRECTOR
                && caller.stream()
                        .filter(grant -> grant.role() == Role.DIRECTOR)
                        .anyMatch(grant -> grant.establishmentId() == null
                                || Objects.equals(grant.establishmentId(), establishmentId));
    }

    /**
     * Same as {@link #mayGive}, plus: an owner sees owners, and a director of some schools sees who works there
     * through "all schools".
     */
    public static boolean maySee(Collection<AccessGrant> caller, Role role, @Nullable UUID establishmentId) {
        if (mayGive(caller, role, establishmentId)) {
            return true;
        }
        if (role == Role.OWNER) {
            return isOwner(caller);
        }
        return establishmentId == null
                && isManaged(role)
                && role != Role.DIRECTOR
                && caller.stream().anyMatch(grant -> grant.role() == Role.DIRECTOR);
    }

    static boolean isOwner(Collection<AccessGrant> caller) {
        return caller.stream().anyMatch(grant -> grant.role() == Role.OWNER);
    }
}
