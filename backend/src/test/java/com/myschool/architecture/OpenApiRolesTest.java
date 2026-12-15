package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import org.junit.jupiter.api.Test;

/** F-004 AC-12: every operation declares x-roles; platform operations are PLATFORM_ADMIN only. */
class OpenApiRolesTest {

    // AC-12
    @Test
    void operations_all_declareRoles() {
        assertThat(OpenApiOperations.all())
                .isNotEmpty()
                .allSatisfy(operation ->
                        assertThat(operation.roles()).as(operation.toString()).isNotEmpty());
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
