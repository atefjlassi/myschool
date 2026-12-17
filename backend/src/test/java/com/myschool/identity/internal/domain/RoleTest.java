package com.myschool.identity.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.EnumMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** F-006 design 1 / ADR-0013 section 1: every role is classified as staff or family. */
class RoleTest {

    private static final Map<Role, Boolean> ADR_0013 = new EnumMap<>(Map.of(
            Role.OWNER, true,
            Role.DIRECTOR, true,
            Role.SECRETARY, true,
            Role.ACCOUNTANT, true,
            Role.TEACHER, true,
            Role.PARENT, false,
            Role.STUDENT, false));

    // Business rule: a future role must be classified when added (this map must then be updated)
    @Test
    void isStaff_everyRole_classifiedAsAdr0013() {
        assertThat(ADR_0013).containsOnlyKeys(Role.values());
        for (Role role : Role.values()) {
            assertThat(role.isStaff()).as(role.name()).isEqualTo(ADR_0013.get(role));
        }
    }
}
