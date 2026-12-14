package com.myschool;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;

/** AC-14: the dev seed is only ever loaded by the {@code local} profile. */
class FlywayLocationsTest {

    private static final String LOCATIONS = "spring.flyway.locations";

    // AC-14
    @Test
    void flywayLocations_defaultConfig_migrationsOnly() throws IOException {
        assertThat(property("src/main/resources/application.yml", LOCATIONS)).isEqualTo("classpath:db/migration");
    }

    // AC-14
    @Test
    void flywayLocations_localProfile_addsSeed() throws IOException {
        assertThat(property("src/main/resources/application-local.yml", LOCATIONS))
                .isEqualTo("classpath:db/migration,classpath:db/seed/local");
    }

    // AC-14: tests never override it (they run with migrations only, except LocalSeedIT explicitly)
    @Test
    void flywayLocations_testConfig_notOverridden() throws IOException {
        assertThat(property("src/test/resources/config/application.yml", LOCATIONS))
                .isNull();
    }

    @Test
    void seed_location_isOutsideMigrationFolder() {
        assertThat(new ClassPathResource("db/seed/local/R__local_seed.sql").exists())
                .isTrue();
        assertThat(new ClassPathResource("db/migration/R__local_seed.sql").exists())
                .isFalse();
    }

    private static Object property(String file, String name) throws IOException {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader().load(file, new FileSystemResource(file));
        return sources.stream()
                .map(source -> source.getProperty(name))
                .filter(value -> value != null)
                .findFirst()
                .orElse(null);
    }
}
