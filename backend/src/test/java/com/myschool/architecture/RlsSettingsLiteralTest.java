package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * ADR-0009: only {@code com.myschool.shared.tenant.internal} may set or name the RLS settings. A
 * {@code set_config('app.platform', 'on', ...)} anywhere else would be a second, unaudited bypass.
 * Scans Java string literals (and text blocks) of {@code src/main/java}; comments are ignored, SQL
 * migrations and the dev seed are not Java and are out of scope.
 */
class RlsSettingsLiteralTest {

    private static final Path MAIN_SOURCES = Path.of("src/main/java");
    private static final Path ALLOWED = Path.of("src/main/java/com/myschool/shared/tenant/internal");
    private static final List<String> FORBIDDEN = List.of("set_config", "app.platform", "app.tenant_id", "app.user_id");

    /**
     * F-004 design 2.3 / ADR-0011: the invitation token lookup sets its own (read-only policy) setting,
     * so it may contain {@code set_config} — and none of the tenant/platform settings.
     */
    private static final Map<Path, Set<String>> ALLOWED_TOKENS = Map.of(
            Path.of("src/main/java/com/myschool/identity/internal/invitation/InvitationTokenLookup.java"),
            Set.of("set_config"));

    @Test
    void mainSources_outsideTenantInternal_neverUseRlsSettingLiterals() throws IOException {
        List<String> violations = new ArrayList<>();
        try (Stream<Path> files = Files.walk(MAIN_SOURCES)) {
            for (Path file : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                if (file.startsWith(ALLOWED)) {
                    continue;
                }
                for (String literal : stringLiterals(Files.readString(file, StandardCharsets.UTF_8))) {
                    Set<String> allowed = ALLOWED_TOKENS.getOrDefault(file, Set.of());
                    FORBIDDEN.stream()
                            .filter(token -> !allowed.contains(token))
                            .filter(literal::contains)
                            .forEach(token -> violations.add(file + ": \"" + token + "\""));
                }
            }
        }

        assertThat(violations).isEmpty();
    }

    @Test
    void stringLiterals_codeWithCommentsAndTextBlocks_extractsOnlyLiterals() {
        String source = """
                // set_config in a comment
                /* app.platform in a block comment */
                String a = "x\\"app.tenant_id"; char c = '"';
                String b = \"""
                    SELECT set_config('app.user_id', ?, true)
                    \""";
                """;

        assertThat(stringLiterals(source))
                .hasSize(2)
                .anySatisfy(l -> assertThat(l).contains("app.tenant_id"))
                .anySatisfy(l -> assertThat(l).contains("set_config('app.user_id'"))
                .noneSatisfy(l -> assertThat(l).contains("app.platform"));
    }

    /** Minimal Java lexer: string literals and text blocks, skipping comments and char literals. */
    static List<String> stringLiterals(String source) {
        List<String> literals = new ArrayList<>();
        int i = 0;
        int n = source.length();
        while (i < n) {
            char c = source.charAt(i);
            if (source.startsWith("//", i)) {
                int end = source.indexOf('\n', i);
                i = end < 0 ? n : end + 1;
            } else if (source.startsWith("/*", i)) {
                int end = source.indexOf("*/", i + 2);
                i = end < 0 ? n : end + 2;
            } else if (source.startsWith("\"\"\"", i)) {
                int end = source.indexOf("\"\"\"", i + 3);
                end = end < 0 ? n : end;
                literals.add(source.substring(i + 3, end));
                i = Math.min(n, end + 3);
            } else if (c == '"' || c == '\'') {
                StringBuilder literal = new StringBuilder();
                int j = i + 1;
                while (j < n && source.charAt(j) != c && source.charAt(j) != '\n') {
                    if (source.charAt(j) == '\\' && j + 1 < n) {
                        literal.append(source.charAt(j + 1));
                        j += 2;
                    } else {
                        literal.append(source.charAt(j++));
                    }
                }
                if (c == '"') {
                    literals.add(literal.toString());
                }
                i = j + 1;
            } else {
                i++;
            }
        }
        return literals;
    }
}
