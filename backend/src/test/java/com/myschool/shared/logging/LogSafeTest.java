package com.myschool.shared.logging;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

class LogSafeTest {

    @Test
    void sanitize_causeChainWithPersonalData_keepsClassesAndFramesDropsMessages() {
        SQLException root = new SQLException("Failing row contains (x, amel@example.tn, Amel Ben Salah)");
        DataIntegrityViolationException original =
                new DataIntegrityViolationException("could not execute: amel@example.tn", root);

        Throwable sanitized = LogSafe.sanitize(original);

        assertThat(sanitized.getMessage()).isEqualTo(DataIntegrityViolationException.class.getName());
        assertThat(sanitized.getStackTrace()).isEqualTo(original.getStackTrace());
        assertThat(sanitized.getCause().getMessage()).isEqualTo(SQLException.class.getName());
        assertThat(sanitized.getCause().getCause()).isNull();
        assertThat(sanitized.toString() + sanitized.getCause())
                .doesNotContain("amel@example.tn")
                .doesNotContain("Amel Ben Salah");
    }

    @Test
    void sanitize_null_returnsNull() {
        assertThat(LogSafe.sanitize(null)).isNull();
    }
}
