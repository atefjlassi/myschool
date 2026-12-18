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
}
