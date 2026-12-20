package com.myschool.student.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.api.model.FamilyAction;
import com.myschool.api.model.StudentAction;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import com.myschool.student.StudentStatus;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** F-102 design 9.3: the {@code allowedActions} matrix (role × scope × state × suspended). */
class StudentPermissionsTest {

    private static final UUID E1 = UUID.randomUUID();
    private static final UUID E2 = UUID.randomUUID();

    private static Set<AccessGrant> owner() {
        return Set.of(new AccessGrant(Role.OWNER, null));
    }

    private static Set<AccessGrant> scoped(Role role) {
        return Set.of(new AccessGrant(role, E1));
    }

    static Stream<Arguments> studentMatrix() {
        return Stream.of(
                // OWNER, 2 establishments, active
                Arguments.of(
                        owner(),
                        E1,
                        StudentStatus.ACTIVE,
                        false,
                        2,
                        List.of(
                                StudentAction.EDIT,
                                StudentAction.EDIT_MATRICULE,
                                StudentAction.ARCHIVE,
                                StudentAction.MOVE_FAMILY,
                                StudentAction.CHANGE_ESTABLISHMENT,
                                StudentAction.DELETE,
                                StudentAction.ADD_SIBLING,
                                StudentAction.VIEW_HISTORY)),
                // OWNER, one establishment, archived: restore, no establishment change, no archive
                Arguments.of(
                        owner(),
                        E1,
                        StudentStatus.ARCHIVED,
                        false,
                        1,
                        List.of(
                                StudentAction.EDIT,
                                StudentAction.EDIT_MATRICULE,
                                StudentAction.RESTORE,
                                StudentAction.MOVE_FAMILY,
                                StudentAction.DELETE,
                                StudentAction.ADD_SIBLING,
                                StudentAction.VIEW_HISTORY)),
                // DIRECTOR of E1 on an E1 student
                Arguments.of(
                        scoped(Role.DIRECTOR),
                        E1,
                        StudentStatus.ACTIVE,
                        false,
                        2,
                        List.of(
                                StudentAction.EDIT,
                                StudentAction.EDIT_MATRICULE,
                                StudentAction.ARCHIVE,
                                StudentAction.MOVE_FAMILY,
                                StudentAction.DELETE,
                                StudentAction.ADD_SIBLING,
                                StudentAction.VIEW_HISTORY)),
                // SECRETARY of E1: edit, archive, add sibling; no restore even when archived
                Arguments.of(
                        scoped(Role.SECRETARY),
                        E1,
                        StudentStatus.ACTIVE,
                        false,
                        2,
                        List.of(StudentAction.EDIT, StudentAction.ARCHIVE, StudentAction.ADD_SIBLING)),
                Arguments.of(
                        scoped(Role.SECRETARY),
                        E1,
                        StudentStatus.ARCHIVED,
                        false,
                        2,
                        List.of(StudentAction.EDIT, StudentAction.ADD_SIBLING)),
                // ACCOUNTANT: read only
                Arguments.of(scoped(Role.ACCOUNTANT), E1, StudentStatus.ACTIVE, false, 2, List.of()),
                // SECRETARY of E1 and ACCOUNTANT of E2 on an E2 student: only adding a sibling (to E1)
                Arguments.of(
                        Set.of(new AccessGrant(Role.SECRETARY, E1), new AccessGrant(Role.ACCOUNTANT, E2)),
                        E2,
                        StudentStatus.ACTIVE,
                        false,
                        2,
                        List.of(StudentAction.ADD_SIBLING)),
                // suspended organization: no write action, the history stays
                Arguments.of(owner(), E1, StudentStatus.ACTIVE, true, 2, List.of(StudentAction.VIEW_HISTORY)),
                Arguments.of(scoped(Role.SECRETARY), E1, StudentStatus.ACTIVE, true, 2, List.of()));
    }

    @ParameterizedTest
    @MethodSource("studentMatrix")
    void forStudent_matrix(
            Set<AccessGrant> grants,
            UUID establishment,
            StudentStatus status,
            boolean suspended,
            int establishments,
            List<StudentAction> expected) {
        var caller = new StudentPermissions.Caller(grants, suspended, establishments);

        assertThat(StudentPermissions.forStudent(caller, establishment, status)).containsExactlyElementsOf(expected);
    }

    static Stream<Arguments> familyMatrix() {
        List<FamilyAction> guardianWrites = List.of(
                FamilyAction.EDIT_ADDRESS,
                FamilyAction.ADD_GUARDIAN,
                FamilyAction.EDIT_GUARDIAN,
                FamilyAction.SET_PRIMARY_GUARDIAN,
                FamilyAction.REMOVE_GUARDIAN);
        return Stream.of(
                // OWNER, family with students: no delete
                Arguments.of(
                        owner(),
                        List.of(E1),
                        false,
                        concat(guardianWrites, FamilyAction.ADD_SIBLING, FamilyAction.VIEW_HISTORY)),
                // OWNER, family with no student: delete
                Arguments.of(
                        owner(),
                        List.of(),
                        false,
                        concat(
                                guardianWrites,
                                FamilyAction.ADD_SIBLING,
                                FamilyAction.DELETE,
                                FamilyAction.VIEW_HISTORY)),
                // DIRECTOR of E1, a child in E1 and E2
                Arguments.of(
                        scoped(Role.DIRECTOR),
                        List.of(E1, E2),
                        false,
                        concat(guardianWrites, FamilyAction.ADD_SIBLING, FamilyAction.VIEW_HISTORY)),
                // SECRETARY of E1: no history
                Arguments.of(
                        scoped(Role.SECRETARY), List.of(E1), false, concat(guardianWrites, FamilyAction.ADD_SIBLING)),
                // ACCOUNTANT: nothing
                Arguments.of(scoped(Role.ACCOUNTANT), List.of(E1), false, List.of()),
                // suspended
                Arguments.of(owner(), List.of(), true, List.of(FamilyAction.VIEW_HISTORY)));
    }

    @ParameterizedTest
    @MethodSource("familyMatrix")
    void forFamily_matrix(
            Set<AccessGrant> grants, List<UUID> studentEstablishments, boolean suspended, List<FamilyAction> expected) {
        var caller = new StudentPermissions.Caller(grants, suspended, 2);

        assertThat(StudentPermissions.forFamily(caller, studentEstablishments)).containsExactlyElementsOf(expected);
    }

    private static List<FamilyAction> concat(List<FamilyAction> head, FamilyAction... tail) {
        return Stream.concat(head.stream(), Stream.of(tail)).toList();
    }
}
