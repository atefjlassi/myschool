package com.myschool;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.info.BuildProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** Full context against a Testcontainers PostgreSQL (postgres:18-alpine). */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ApplicationIT {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private MockMvcTester mvc;

    @Autowired
    private BuildProperties buildProperties;

    // AC-2: Flyway applied the baseline migration
    @Test
    void flyway_onStartup_appliesBaselineMigration() {
        List<String> versions = jdbcTemplate.queryForList(
                "select version from flyway_schema_history where success = true order by installed_rank", String.class);

        assertThat(versions).contains("202612031200");
    }

    // AC-2 / AC-3: context loads and /actuator/health reports UP
    @Test
    void actuatorHealth_contextLoaded_isUp() {
        assertThat(mvc.get().uri("/actuator/health"))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .extractingPath("$.status")
                .isEqualTo("UP");
    }

    // AC-4: system/info served from the real build-info (spring-boot-maven-plugin build-info goal)
    @Test
    void getSystemInfo_fullContext_returnsBuildInfo() {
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
