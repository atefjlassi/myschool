package com.myschool;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.Test;
import org.springframework.boot.info.BuildProperties;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** Full context against a Testcontainers PostgreSQL (postgres:18-alpine). */
@TenantIsolationTest
@RequiredArgsConstructor
class ApplicationIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final BuildProperties buildProperties;

    // F-001 AC-2 / F-002 AC-12: Flyway applied the baseline and every F-002 migration (as the owner role;
    // the app role cannot read flyway_schema_history). The context started with ddl-auto=validate,
    // so the entity mappings match the schema.
    @Test
    void flyway_onStartup_appliesAllMigrations() {
        List<String> versions = fixture.owner()
                .sql("select version from flyway_schema_history where success = true order by installed_rank")
                .query(String.class)
                .list();

        assertThat(versions)
                .containsSubsequence("202612031200", "202612141000", "202612141010", "202612141020", "202612141030");
        assertThat(fixture.owner()
                        .sql("select count(*) from flyway_schema_history where script like 'R__%'")
                        .query(Long.class)
                        .single())
                .as("the local dev seed never runs outside the local profile")
                .isZero();
    }

    // F-001 AC-2 / AC-3: context loads and /actuator/health reports UP (public)
    @Test
    void actuatorHealth_contextLoaded_isUp() {
        assertThat(mvc.get().uri("/actuator/health"))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .extractingPath("$.status")
                .isEqualTo("UP");
    }

    // F-001 AC-4 / F-002 AC-7: system/info is still public and served from the real build-info
    @Test
    void getSystemInfo_fullContextWithoutToken_returnsBuildInfo() {
        assertThat(mvc.get().uri("/api/v1/system/info"))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.name").isEqualTo(buildProperties.getName());
                    assertThat(json).extractingPath("$.version").isEqualTo(buildProperties.getVersion());
                    assertThat(json).extractingPath("$.buildTime").asString().isNotBlank();
                });
    }
}
