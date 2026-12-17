package com.myschool.identity.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;

/**
 * F-006 design 1: the SQL classification {@code membership_role_is_staff} equals {@link Role#isStaff()},
 * and the roles allowed by {@code ck_membership_role} are exactly {@link Role#values()}.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class RoleClassificationIT {

    private final TenantFixture fixture;

    @Test
    void sqlFunction_everyRole_equalsJava() {
        for (Role role : Role.values()) {
            assertThat(fixture.owner()
                            .sql("SELECT membership_role_is_staff(?)")
                            .param(role.name())
                            .query(Boolean.class)
                            .single())
                    .as(role.name())
                    .isEqualTo(role.isStaff());
        }
    }

    @Test
    void membershipRoleCheck_values_equalRoleEnum() {
        String definition = fixture.owner()
                .sql("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_membership_role'")
                .query(String.class)
                .single();
        Matcher quoted = Pattern.compile("'([A-Z_]+)'").matcher(definition);
        Set<String> values = new HashSet<>();
        while (quoted.find()) {
            values.add(quoted.group(1));
        }

        assertThat(values)
                .isEqualTo(Arrays.stream(Role.values()).map(Role::name).collect(Collectors.toSet()));
    }

    @Test
    void sqlFunction_unknownRole_raises22023() {
        assertThatThrownBy(() -> fixture.owner()
                        .sql("SELECT membership_role_is_staff('JANITOR')")
                        .query(Boolean.class)
                        .single())
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("not classified")
                .satisfies(
                        e -> assertThat(((SQLException) ((DataAccessException) e).getMostSpecificCause()).getSQLState())
                                .isEqualTo("22023"));
    }
}
