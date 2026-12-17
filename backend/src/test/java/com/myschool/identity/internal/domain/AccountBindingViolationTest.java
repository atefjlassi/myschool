package com.myschool.identity.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

/** F-006 design 4: the database guard's refusal is recognized in the cause chain, nothing else is. */
class AccountBindingViolationTest {

    private static final String GUARD_MESSAGE = "ERROR: account is bound to another organization (ADR-0013):"
            + " violates check constraint \"ck_account_binding_staff_single_org\"";

    @Test
    void matches_hibernateConstraintName_true() {
        SQLException sql = new SQLException("x", "23514");
        Exception e = new DataIntegrityViolationException(
                "x", new ConstraintViolationException("x", sql, "ck_account_binding_staff_single_org"));

        assertThat(AccountBindingViolation.matches(e)).isTrue();
    }

    @Test
    void matches_sqlExceptionCheckViolationWithConstraintInMessage_true() {
        Exception e = new DataIntegrityViolationException("x", new SQLException(GUARD_MESSAGE, "23514"));

        assertThat(AccountBindingViolation.matches(e)).isTrue();
    }

    @Test
    void matches_otherConstraintOrState_false() {
        assertThat(AccountBindingViolation.matches(new DataIntegrityViolationException(
                        "x", new SQLException("violates check constraint \"ck_membership_owner_org_wide\"", "23514"))))
                .isFalse();
        assertThat(AccountBindingViolation.matches(
                        new DataIntegrityViolationException("x", new SQLException(GUARD_MESSAGE, "23505"))))
                .isFalse();
        assertThat(AccountBindingViolation.matches(new DataIntegrityViolationException(
                        "x",
                        new ConstraintViolationException(
                                "x", new SQLException("x", "23505"), "uq_membership_tenant_user_role_establishment"))))
                .isFalse();
        assertThat(AccountBindingViolation.matches(new IllegalStateException())).isFalse();
    }
}
