package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import java.util.List;
import org.junit.jupiter.api.Test;

/** F-004 AC-12: every operation declares x-roles; platform operations are PLATFORM_ADMIN only. */
class OpenApiRolesTest {

    private static final List<String> MEMBERSHIP_ROLES =
            List.of("OWNER", "DIRECTOR", "SECRETARY", "ACCOUNTANT", "TEACHER", "PARENT", "STUDENT");

    // AC-12
    @Test
    void operations_all_declareRoles() {
        assertThat(OpenApiOperations.all())
                .isNotEmpty()
                .allSatisfy(operation ->
                        assertThat(operation.roles()).as(operation.toString()).isNotEmpty());
    }

    // F-101 design 10 / ADR-0014: every {establishmentId} path is flagged x-establishment-scoped and
    // declares membership roles only; nothing else is flagged
    @Test
    void establishmentPaths_all_flaggedWithMembershipRoles() {
        List<Operation> withEstablishmentId = OpenApiOperations.all().stream()
                .filter(operation -> operation.path().contains("{establishmentId}"))
                .toList();

        assertThat(withEstablishmentId).isNotEmpty().allSatisfy(operation -> {
            assertThat(operation.establishmentScoped()).as(operation.toString()).isTrue();
            assertThat(operation.roles()).as(operation.toString()).isSubsetOf(MEMBERSHIP_ROLES);
        });
        assertThat(OpenApiOperations.establishmentScoped()).containsExactlyInAnyOrderElementsOf(withEstablishmentId);
    }

    // AC-12
    @Test
    void platformOperations_all_onlyPlatformAdmin() {
        assertThat(OpenApiOperations.platform())
                .hasSize(10)
                .extracting(Operation::roles)
                .allSatisfy(roles -> assertThat(roles).containsExactly("PLATFORM_ADMIN"));
    }

    // F-102 design 9.1 / ADR-0014 §1b: every {studentId}/{familyId} operation is flagged x-record-scope
    // (STUDENT or FAMILY), except addStudentToFamily (documented exception); membership roles only; nothing
    // else is flagged
    @Test
    void recordPaths_all_flaggedWithMembershipRoles() {
        List<Operation> withRecordId = OpenApiOperations.all().stream()
                // F-104: the fees of a student belong to the establishment that charged them (ADR-0017)
                .filter(operation -> !operation.path().contains("{establishmentId}"))
                .filter(operation -> operation.path().contains("{studentId}")
                        || operation.path().contains("{familyId}"))
                .filter(operation -> !operation.operationId().equals("addStudentToFamily"))
                .toList();

        assertThat(withRecordId).hasSize(24).allSatisfy(operation -> {
            String expected = operation.path().contains("{studentId}") ? "STUDENT" : "FAMILY";
            assertThat(operation.recordScope()).as(operation.toString()).isEqualTo(expected);
            assertThat(operation.roles()).as(operation.toString()).isSubsetOf(MEMBERSHIP_ROLES);
        });
        assertThat(OpenApiOperations.recordScoped()).containsExactlyInAnyOrderElementsOf(withRecordId);
        assertThat(OpenApiOperations.all())
                .filteredOn(operation -> operation.operationId().equals("addStudentToFamily"))
                .singleElement()
                .satisfies(operation -> assertThat(operation.recordScope()).isNull());
    }

    // F-111 AC-14, ADR-0029 §4: all that a teacher can call. Another operation needs an approved spec.
    @Test
    void teacher_myClassesOnly() {
        assertThat(OpenApiOperations.all())
                .filteredOn(operation -> operation.roles().contains("TEACHER"))
                .allSatisfy(operation -> assertThat(operation.roles()).containsExactly("TEACHER"))
                .extracting(Operation::operationId)
                .containsExactlyInAnyOrder("getMyClasses", "getMyClass");
    }

    // F-102 design 13 (23) F-103 (4 under /students) and F-104 (4 on the fees of a family): membership roles only,
    // never
    // TEACHER/PARENT/STUDENT (AC-30)
    @Test
    void studentOperations_thirtyOne_staffRolesOnly() {
        assertThat(OpenApiOperations.f102())
                .hasSize(31)
                .allSatisfy(operation -> assertThat(operation.roles())
                        .as(operation.toString())
                        .isNotEmpty()
                        .isSubsetOf("OWNER", "DIRECTOR", "SECRETARY", "ACCOUNTANT"));
    }
}
