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

    // F-004 design 6.6: invitation tokens never appear in logged paths or problem instances
    @Test
    void maskPath_invitationPaths_tokenMasked() {
        String token = "q3Xk2VbW8pT0yZr5LmN9aB4cD7eF1gH6iJ2kL0mN3oP";

        assertThat(LogSafe.maskPath("/api/v1/invitations/" + token)).isEqualTo("/api/v1/invitations/:token");
        assertThat(LogSafe.maskPath("/api/v1/invitations/" + token + "/accept"))
                .isEqualTo("/api/v1/invitations/:token/accept");
        assertThat(LogSafe.maskPath("/api/v1/invitations/short")).isEqualTo("/api/v1/invitations/:token");
        assertThat(LogSafe.maskPath("http://localhost:3000/ar/invitations/" + token))
                .isEqualTo("http://localhost:3000/ar/invitations/:token");
        String platform = "/api/v1/platform/organizations/0193b1c2-7a00-7000-8000-00000000000a/invitations"
                + "/0193b1c2-7a00-7000-8000-000000000401/resend";
        assertThat(LogSafe.maskPath(platform)).isEqualTo(platform);
    }
}
