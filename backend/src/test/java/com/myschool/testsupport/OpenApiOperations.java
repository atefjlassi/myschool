package com.myschool.testsupport;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/** Operations of the contract {@code docs/api/openapi.yaml} (the build's {@code openapi.spec}). */
public final class OpenApiOperations {

    public static final Path SPEC = Path.of("../docs/api/openapi.yaml");
    private static final Set<String> METHODS = Set.of("get", "post", "put", "patch", "delete");

    /**
     * One operation: HTTP method, path template, operationId, {@code x-roles}, {@code
     * x-establishment-scoped} (F-101, ADR-0014), {@code x-record-scope} (F-102, ADR-0014 §1b; null when
     * absent).
     */
    public record Operation(
            String method,
            String path,
            String operationId,
            List<String> roles,
            boolean establishmentScoped,
            String recordScope) {

        @Override
        public String toString() {
            return method.toUpperCase() + " " + path + " (" + operationId + ")";
        }
    }

    private OpenApiOperations() {}

    @SuppressWarnings("unchecked")
    public static List<Operation> all() {
        Map<String, Object> spec;
        try (InputStream in = Files.newInputStream(SPEC)) {
            spec = new Yaml(new SafeConstructor(new LoaderOptions())).load(in);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot read " + SPEC, e);
        }
        List<Operation> operations = new ArrayList<>();
        Map<String, Object> paths = (Map<String, Object>) spec.get("paths");
        paths.forEach((path, item) -> ((Map<String, Object>) item).forEach((key, value) -> {
            // x-planned: designed, not served yet
            if (METHODS.contains(key) && !Boolean.TRUE.equals(((Map<String, Object>) value).get("x-planned"))) {
                Map<String, Object> operation = (Map<String, Object>) value;
                Object roles = operation.get("x-roles");
                operations.add(new Operation(
                        key,
                        path,
                        (String) operation.get("operationId"),
                        roles instanceof List<?> list ? (List<String>) list : List.of(),
                        Boolean.TRUE.equals(operation.get("x-establishment-scoped")),
                        (String) operation.get("x-record-scope")));
            }
        }));
        return operations;
    }

    public static List<Operation> platform() {
        return all().stream()
                .filter(operation -> operation.path().startsWith("/api/v1/platform/"))
                .toList();
    }

    /** Operations flagged {@code x-establishment-scoped: true} (F-101). */
    public static List<Operation> establishmentScoped() {
        return all().stream().filter(Operation::establishmentScoped).toList();
    }

    /** Operations flagged {@code x-record-scope} (F-102, ADR-0014 §1b). */
    public static List<Operation> recordScoped() {
        return all().stream()
                .filter(operation -> operation.recordScope() != null)
                .toList();
    }

    /** F-102 operations (students, families, family lookups, matricule settings). */
    public static List<Operation> f102() {
        return all().stream()
                .filter(operation -> operation.path().startsWith("/api/v1/students")
                        || operation.path().startsWith("/api/v1/families")
                        || operation.path().startsWith("/api/v1/family-lookups")
                        || operation.path().startsWith("/api/v1/student-numbering"))
                .toList();
    }

    /** The path with every {@code {param}} replaced by a syntactically valid value. */
    public static String concretePath(Operation operation) {
        return operation
                .path()
                .replace("{organizationId}", "00000000-0000-7000-8000-00000000000a")
                .replace("{invitationId}", "00000000-0000-7000-8000-000000000999")
                .replace("{establishmentId}", TenantFixture.ESTABLISHMENT_A2.toString())
                .replace("{academicYearId}", "00000000-0000-7000-8000-000000000998")
                .replace("{offeredLevelId}", "00000000-0000-7000-8000-000000000997")
                .replace("{schoolClassId}", "00000000-0000-7000-8000-000000000996")
                .replace("{schoolServiceId}", "00000000-0000-7000-8000-000000000995")
                .replace("{studentId}", "00000000-0000-7000-8000-000000000994")
                .replace("{familyId}", "00000000-0000-7000-8000-000000000993")
                .replace("{guardianId}", "00000000-0000-7000-8000-000000000992")
                .replace("{studentImportId}", "00000000-0000-7000-8000-000000000990")
                .replace("{feeId}", "00000000-0000-7000-8000-000000000989")
                .replace("{subscriptionId}", "00000000-0000-7000-8000-000000000988")
                .replace("{installmentId}", "00000000-0000-7000-8000-000000000987")
                .replace("{studentDiscountId}", "00000000-0000-7000-8000-000000000986")
                .replace("{feeReviewId}", "00000000-0000-7000-8000-000000000985")
                .replace("{paymentMeansId}", "00000000-0000-7000-8000-000000000983")
                .replace("{creditUseId}", "00000000-0000-7000-8000-000000000982")
                .replace("{refundId}", "00000000-0000-7000-8000-000000000981")
                .replace("{paymentId}", "00000000-0000-7000-8000-000000000984")
                .replace("{userId}", "00000000-0000-7000-8000-000000000980")
                .replace("{accessId}", "00000000-0000-7000-8000-000000000979")
                .replace("{subjectId}", "00000000-0000-7000-8000-000000000978")
                .replace("{levelSubjectId}", "00000000-0000-7000-8000-000000000977")
                .replace("{month}", "2026-10")
                .replace("{enrollmentId}", "00000000-0000-7000-8000-000000000991")
                .replace("{token}", "a".repeat(43));
    }
}
