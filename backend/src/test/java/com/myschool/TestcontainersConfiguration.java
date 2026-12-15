package com.myschool;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

/**
 * Single PostgreSQL container definition shared by all integration tests, with the same two roles as
 * docker compose (ADR-0009): {@code docker/postgres/init/02-myschool-roles.sql} is copied into the
 * container's init directory (Maven test resource {@code db-init/}).
 *
 * <p>No {@code @ServiceConnection}: the container's default user is a superuser, which bypasses RLS
 * and would make the isolation tests meaningless. The DataSource uses {@code myschool_app}, Flyway
 * uses {@code myschool_owner}.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    public static final DockerImageName POSTGRES_IMAGE = DockerImageName.parse("postgres:18-alpine");

    public static final String DATABASE = "myschool";
    public static final String OWNER_USER = "myschool_owner";
    public static final String OWNER_PASSWORD = "test-owner-password";
    public static final String APP_USER = "myschool_app";
    public static final String APP_PASSWORD = "test-app-password";

    @Bean
    PostgreSQLContainer postgresContainer() {
        return new PostgreSQLContainer(POSTGRES_IMAGE)
                .withDatabaseName(DATABASE)
                .withEnv("MYSCHOOL_DB_OWNER_USER", OWNER_USER)
                .withEnv("MYSCHOOL_DB_OWNER_PASSWORD", OWNER_PASSWORD)
                .withEnv("MYSCHOOL_DB_APP_USER", APP_USER)
                .withEnv("MYSCHOOL_DB_APP_PASSWORD", APP_PASSWORD)
                .withCopyFileToContainer(
                        MountableFile.forClasspathResource("db-init/02-myschool-roles.sql"),
                        "/docker-entrypoint-initdb.d/02-myschool-roles.sql");
    }

    @Bean
    DynamicPropertyRegistrar databaseProperties(PostgreSQLContainer postgres) {
        return registry -> {
            registry.add("spring.datasource.url", postgres::getJdbcUrl);
            registry.add("spring.datasource.username", () -> APP_USER);
            registry.add("spring.datasource.password", () -> APP_PASSWORD);
            registry.add("spring.flyway.url", postgres::getJdbcUrl);
            registry.add("spring.flyway.user", () -> OWNER_USER);
            registry.add("spring.flyway.password", () -> OWNER_PASSWORD);
            registry.add("spring.flyway.placeholders.app_role", () -> APP_USER);
        };
    }
}
