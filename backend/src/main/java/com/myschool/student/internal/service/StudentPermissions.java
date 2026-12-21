package com.myschool.student.internal.service;

import com.myschool.api.model.FamilyAction;
import com.myschool.api.model.StudentAction;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import com.myschool.student.StudentStatus;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * {@code allowedActions} of a student or a family (F-102 design 9.3, Gate 1b): one pure policy computed from
 * the caller's grants, the record's establishment(s) and state, and the organization's status (a suspended
 * organization gets no write action). The server still checks every action; this only drives the UI.
 */
final class StudentPermissions {

    private static final Role[] WRITE = {Role.OWNER, Role.DIRECTOR, Role.SECRETARY};
    private static final Role[] MANAGE = {Role.OWNER, Role.DIRECTOR};

    private StudentPermissions() {}

    /**
     * The caller as the policy sees it.
     *
     * @param readOnly the organization does not accept writes (suspended)
     * @param establishmentCount establishments of the organization (establishment change needs two)
     */
    record Caller(Set<AccessGrant> grants, boolean readOnly, int establishmentCount) {

        Caller {
            grants = Set.copyOf(grants);
        }

        boolean can(UUID establishmentId, Role... roles) {
            List<Role> wanted = Arrays.asList(roles);
            return grants.stream().anyMatch(grant -> wanted.contains(grant.role()) && grant.covers(establishmentId));
        }

        boolean hasAny(Role... roles) {
            List<Role> wanted = Arrays.asList(roles);
            return grants.stream().anyMatch(grant -> wanted.contains(grant.role()));
        }

        /** Family visibility with {@code roles} (design 2): organization-wide, or one student covered. */
        boolean seesFamily(Collection<UUID> studentEstablishments, Role... roles) {
            List<Role> wanted = Arrays.asList(roles);
            return grants.stream()
                    .filter(grant -> wanted.contains(grant.role()))
                    .anyMatch(grant ->
                            grant.establishmentId() == null || studentEstablishments.contains(grant.establishmentId()));
        }
    }

    static List<StudentAction> forStudent(Caller caller, UUID establishmentId, StudentStatus status) {
        List<StudentAction> actions = new ArrayList<>();
        boolean manage = caller.can(establishmentId, MANAGE);
        if (!caller.readOnly()) {
            boolean write = caller.can(establishmentId, WRITE);
            if (write) {
                actions.add(StudentAction.EDIT);
            }
            if (manage) {
                actions.add(StudentAction.EDIT_MATRICULE);
            }
            if (write && status == StudentStatus.ACTIVE) {
                actions.add(StudentAction.ARCHIVE);
            }
            if (manage && status == StudentStatus.ARCHIVED) {
                actions.add(StudentAction.RESTORE);
            }
            if (manage) {
                actions.add(StudentAction.MOVE_FAMILY);
            }
            if (caller.can(establishmentId, Role.OWNER) && caller.establishmentCount() >= 2) {
                actions.add(StudentAction.CHANGE_ESTABLISHMENT);
            }
            if (manage) {
                actions.add(StudentAction.DELETE);
            }
            if (caller.hasAny(WRITE)) {
                actions.add(StudentAction.ADD_SIBLING);
            }
        }
        if (manage) {
            actions.add(StudentAction.VIEW_HISTORY);
        }
        return actions;
    }

    static List<FamilyAction> forFamily(Caller caller, Collection<UUID> studentEstablishments) {
        List<FamilyAction> actions = new ArrayList<>();
        if (!caller.readOnly()) {
            if (caller.seesFamily(studentEstablishments, WRITE)) {
                actions.add(FamilyAction.EDIT_ADDRESS);
                actions.add(FamilyAction.ADD_GUARDIAN);
                actions.add(FamilyAction.EDIT_GUARDIAN);
                actions.add(FamilyAction.SET_PRIMARY_GUARDIAN);
                actions.add(FamilyAction.REMOVE_GUARDIAN);
            }
            if (caller.hasAny(WRITE)) {
                actions.add(FamilyAction.ADD_SIBLING);
            }
            if (caller.hasAny(Role.OWNER) && studentEstablishments.isEmpty()) {
                actions.add(FamilyAction.DELETE);
            }
        }
        if (caller.seesFamily(studentEstablishments, MANAGE)) {
            actions.add(FamilyAction.VIEW_HISTORY);
        }
        return actions;
    }
}
