package com.myschool.shared.persistence;

import com.myschool.shared.web.ApiProblemException;
import java.sql.SQLException;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;

/**
 * Maps database integrity violations to business problems (F-101 design 6, AC-8). Uses only the SQL
 * state and the constraint name (never the message's row values: PII).
 */
public final class DataIntegrity {

    public static final String FOREIGN_KEY_VIOLATION = "23503";
    public static final String UNIQUE_VIOLATION = "23505";

    private DataIntegrity() {}

    /**
     * A delete refused by a foreign key (whatever references the row, now or in a later feature) becomes
     * {@code 409 inUseCode}; any other integrity error is returned unchanged.
     */
    public static RuntimeException inUseOr(DataIntegrityViolationException e, String inUseCode) {
        return isForeignKeyViolation(e) ? ApiProblemException.conflict(inUseCode) : e;
    }

    public static boolean isForeignKeyViolation(DataIntegrityViolationException e) {
        return FOREIGN_KEY_VIOLATION.equals(sqlState(e).orElse(null));
    }

    /** True for a unique violation of {@code constraint} (constraint or unique index name). */
    public static boolean isUniqueViolation(DataIntegrityViolationException e, String constraint) {
        return UNIQUE_VIOLATION.equals(sqlState(e).orElse(null))
                && constraint.equalsIgnoreCase(constraintName(e).orElse(""));
    }

    /** Any unique violation: a batched insert does not always name the constraint. */
    public static boolean isUniqueViolation(DataIntegrityViolationException e) {
        return UNIQUE_VIOLATION.equals(sqlState(e).orElse(null));
    }

    static Optional<String> sqlState(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SQLException sql && sql.getSQLState() != null) {
                return Optional.of(sql.getSQLState());
            }
        }
        return Optional.empty();
    }

    static Optional<String> constraintName(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof org.hibernate.exception.ConstraintViolationException violation) {
                return Optional.ofNullable(violation.getConstraintName());
            }
            if (t instanceof SQLException sql) {
                return Optional.ofNullable(fromMessage(sql.getMessage()));
            }
        }
        return Optional.empty();
    }

    /** PostgreSQL: {@code ... violates unique constraint "name"} (the message, without detail). */
    static @Nullable String fromMessage(@Nullable String message) {
        if (message == null) {
            return null;
        }
        int marker = message.indexOf("constraint \"");
        if (marker < 0) {
            return null;
        }
        int start = marker + "constraint \"".length();
        int end = message.indexOf('"', start);
        return end < 0 ? null : message.substring(start, end);
    }
}
