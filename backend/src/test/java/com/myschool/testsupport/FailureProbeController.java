package com.myschool.testsupport;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Test-only endpoint that fails with a database constraint violation whose row contains the given
 * personal data ({@code CHECK} on {@code preferred_locale}: PostgreSQL reports "Failing row contains
 * (...)" with every column value). Used to prove no PII reaches the logs.
 */
@TestComponent
@RestController
@RequiredArgsConstructor
public class FailureProbeController {

    public static final String PATH = "/api/v1/test/pii-failure";

    private final JdbcClient jdbcClient;

    @PostMapping(PATH)
    @PreAuthorize("hasRole('OWNER')")
    @Transactional
    public void failWithPersonalData(@RequestParam String email, @RequestParam String displayName) {
        jdbcClient
                .sql(
                        "INSERT INTO app_user (keycloak_sub, email, display_name, preferred_locale) VALUES (?, ?, ?, 'xx')")
                .params("kc-" + UUID.randomUUID(), email, displayName)
                .update();
    }
}
