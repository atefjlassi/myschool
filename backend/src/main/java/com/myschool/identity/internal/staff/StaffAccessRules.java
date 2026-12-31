package com.myschool.identity.internal.staff;

import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import java.util.Collection;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Who may give, and see, which staff access (F-107 and F-111 "Who can do what", ADR-0028 §4). The only place where these
 * rights are written: invite, resend, revoke, accept, add, change, remove and stop all ask it, for the old and
 * the new access. A null place means all the schools; a {@code TEACHER} access never has it (F-111 AC-2).
 */
public final class StaffAccessRules {

    /** Roles a school gives itself. {@code OWNER} comes from the platform console. */
    private static final Set<Role> MANAGED = Set.of(Role.DIRECTOR, Role.SECRETARY, Role.ACCOUNTANT, Role.TEACHER);

    private StaffAccessRules() {}

    public static boolean isManaged(Role role) {
        return MANAGED.contains(role);
    }

    /** May somebody with the grants {@code caller} give, change or stop {@code role} in this place? */
    public static boolean mayGive(Collection<AccessGrant> caller, Role role, @Nullable UUID establishmentId) {
        if (!isManaged(role) || isTeacherWithoutSchool(role, establishmentId)) {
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
     * through "all schools". A teacher without a school opens nothing and is never shown.
     */
    public static boolean maySee(Collection<AccessGrant> caller, Role role, @Nullable UUID establishmentId) {
        if (mayGive(caller, role, establishmentId)) {
            return true;
        }
        if (role == Role.OWNER) {
            return isOwner(caller);
        }
        return establishmentId == null
                && role != Role.TEACHER
                && isManaged(role)
                && role != Role.DIRECTOR
                && caller.stream().anyMatch(grant -> grant.role() == Role.DIRECTOR);
    }

    private static boolean isTeacherWithoutSchool(Role role, @Nullable UUID establishmentId) {
        return role == Role.TEACHER && establishmentId == null;
    }

    static boolean isOwner(Collection<AccessGrant> caller) {
        return caller.stream().anyMatch(grant -> grant.role() == Role.OWNER);
    }
}
