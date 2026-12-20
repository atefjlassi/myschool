package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.audit.AuditQuery;
import com.myschool.shared.audit.AuditTarget;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition;
import java.io.IOException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * F-102 design 3.5 / ADR-0010 amendment 2026-12-20: the tenant can read its own audit events only "through the
 * history endpoint", which RLS alone cannot know. So: {@code audit_event} appears in Java string literals only
 * in {@code AuditLog} (INSERT, no SELECT) and {@code AuditQuery} (the reader); and {@code AuditQuery}'s only
 * tenant-scope method requires a target. Comments are ignored ({@link RlsSettingsLiteralTest#stringLiterals}).
 */
class AuditReadArchTest {

    private static final Path MAIN_SOURCES = Path.of("src/main/java");
    private static final Path AUDIT_LOG = Path.of("src/main/java/com/myschool/shared/audit/AuditLog.java");
    private static final Path AUDIT_QUERY = Path.of("src/main/java/com/myschool/shared/audit/AuditQuery.java");

    // ADR-0010 amendment: no other production class reads (or names) audit_event in SQL
    @Test
    void auditEventLiterals_onlyInAuditLogAndAuditQuery() throws IOException {
        List<String> violations = new ArrayList<>();
        try (Stream<Path> files = Files.walk(MAIN_SOURCES)) {
            for (Path file : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                for (String literal :
                        RlsSettingsLiteralTest.stringLiterals(Files.readString(file, StandardCharsets.UTF_8))) {
                    String sql = literal.toLowerCase(Locale.ROOT);
                    if (!sql.contains("audit_event")) {
                        continue;
                    }
                    if (file.equals(AUDIT_QUERY)) {
                        continue;
                    }
                    if (file.equals(AUDIT_LOG) && !sql.contains("select")) {
                        continue; // the INSERT of the writer
                    }
                    violations.add(
                            file + ": " + literal.strip().lines().findFirst().orElse(""));
                }
            }
        }

        assertThat(violations).isEmpty();
    }

    // ADR-0010 amendment: AuditQuery exposes the platform page and one tenant reader, which needs a target
    @Test
    void auditQuery_publicMethods_platformPageAndTargetedTenantRead() throws NoSuchMethodException {
        List<String> methods = Arrays.stream(AuditQuery.class.getDeclaredMethods())
                .filter(method -> Modifier.isPublic(method.getModifiers()) && !method.isSynthetic())
                .map(Method::getName)
                .toList();

        assertThat(methods).containsExactlyInAnyOrder("page", "forTarget");
        Method forTarget = AuditQuery.class.getMethod("forTarget", AuditTarget.class, Set.class, int.class, int.class);
        assertThat(forTarget.getParameterTypes()).startsWith(AuditTarget.class);
    }

    // ADR-0010 amendment ("through the history endpoint only"): forTarget is called by the student module's
    // Historique only (F-102; F-005's organization-wide page will extend this list with its own rule)
    @Test
    void forTarget_calledOnlyFromStudentModule() {
        JavaClasses production = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages("com.myschool");

        ArchRuleDefinition.noClasses()
                .that()
                .resideOutsideOfPackages("com.myschool.student..", "com.myschool.shared.audit..")
                .should()
                .callMethod(AuditQuery.class, "forTarget", AuditTarget.class, Set.class, int.class, int.class)
                .check(production);
    }

    // The rule itself: a SELECT naming audit_event elsewhere is reported
    @Test
    void stringLiterals_selectOnAuditEvent_detected() {
        String source = """
                // SELECT * FROM audit_event in a comment is fine
                String sql = "SELECT action FROM audit_event WHERE tenant_id = :t";
                """;

        assertThat(RlsSettingsLiteralTest.stringLiterals(source))
                .singleElement()
                .satisfies(literal -> assertThat(literal).contains("audit_event"));
    }
}
