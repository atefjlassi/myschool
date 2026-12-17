package com.myschool.identity.internal.domain;

import java.sql.SQLException;
import org.hibernate.exception.ConstraintViolationException;

/**
 * F-006 design 4: recognizes the database guard's refusal ({@code ck_account_binding_staff_single_org},
 * raised by the {@code account_binding_apply} trigger on {@code membership}) in an exception's cause
 * chain, so a race lost after the pre-check becomes {@code 409 invitation.accountInOtherOrganization}.
 */
public final class AccountBindingViolation {

    public static final String CONSTRAINT = "ck_account_binding_staff_single_org";

    private static final String CHECK_VIOLATION = "23514";

    private AccountBindingViolation() {}

    public static boolean matches(Throwable exception) {
        for (Throwable cause = exception; cause != null; cause = next(cause)) {
            if (cause instanceof ConstraintViolationException hibernate
                    && CONSTRAINT.equals(hibernate.getConstraintName())) {
                return true;
            }
            if (cause instanceof SQLException sql
                    && CHECK_VIOLATION.equals(sql.getSQLState())
                    && sql.getMessage() != null
                    && sql.getMessage().contains('"' + CONSTRAINT + '"')) {
                return true;
            }
        }
        return false;
    }

    private static Throwable next(Throwable cause) {
        Throwable next = cause.getCause();
        return next == cause ? null : next;
    }
}
