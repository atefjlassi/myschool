package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * F-004 design 2.3 / ADR-0011 section 2: only {@code InvitationTokenLookup} may name {@code
 * app.invitation_token_hash} (the setting that opens the read-only token policy). Source literal
 * scan: string constants are inlined by the compiler, so bytecode rules cannot see them.
 */
class InvitationTokenSettingArchTest {

    private static final Path MAIN_SOURCES = Path.of("src/main/java");
    private static final Path ALLOWED =
            Path.of("src/main/java/com/myschool/identity/internal/invitation/InvitationTokenLookup.java");
    private static final String SETTING = "app.invitation_token_hash";

    // AC-20 / ADR-0011
    @Test
    void tokenHashSetting_onlyInInvitationTokenLookup() throws IOException {
        List<Path> users = new ArrayList<>();
        try (Stream<Path> files = Files.walk(MAIN_SOURCES)) {
            for (Path file : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                boolean uses =
                        RlsSettingsLiteralTest.stringLiterals(Files.readString(file, StandardCharsets.UTF_8)).stream()
                                .anyMatch(literal -> literal.contains(SETTING));
                if (uses) {
                    users.add(file);
                }
            }
        }

        assertThat(users).containsExactly(ALLOWED);
    }
}
