package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.platform.internal.service.OrganizationProfileService;
import com.myschool.testsupport.OpenApiOperations;
import com.myschool.testsupport.OpenApiOperations.Operation;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Parameter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * F-101 AC-10 / ADR-0014: every controller method with an {@code establishmentId} parameter checks the
 * establishment scope with {@code @establishmentAccess.can(#establishmentId, ...)}; every controller
 * method has a {@code @PreAuthorize}. Also design 6.1: the organization profile never takes an
 * organization id from the request.
 */
class EstablishmentScopedEndpointArchTest {

    private static final JavaClasses PRODUCTION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.myschool");

    static final String SCOPE_CHECK = "@establishmentAccess.can(#establishmentId";

    /** The whole expression: the scope check and nothing else (no "or …" / "and …" clause). */
    static final Pattern SCOPE_EXPRESSION =
            Pattern.compile("^@establishmentAccess\\.can\\(#establishmentId((?:,'[A-Z_]+')+)\\)$");

    /** x-roles per operationId (= generated interface method name). */
    static final Map<String, List<String>> ROLES_BY_OPERATION =
            OpenApiOperations.all().stream().collect(Collectors.toMap(Operation::operationId, Operation::roles));

    // AC-10 / ADR-0014
    @Test
    void controllerMethods_withEstablishmentId_checkEstablishmentScope() {
        List<String> scoped = new ArrayList<>();
        List<String> violations = new ArrayList<>();
        for (Method method : controllerMethods()) {
            boolean hasEstablishmentId = Arrays.stream(method.getParameters())
                    .map(Parameter::getName)
                    .anyMatch("establishmentId"::equals);
            if (!hasEstablishmentId) {
                continue;
            }
            scoped.add(method.getName());
            PreAuthorize preAuthorize = method.getAnnotation(PreAuthorize.class);
            String problem = scopeCheckProblem(preAuthorize, ROLES_BY_OPERATION.get(method.getName()));
            if (problem != null) {
                violations.add(method.getDeclaringClass().getSimpleName() + "." + method.getName() + ": " + problem);
            }
        }
        assertThat(scoped).as("parameter names compiled with -parameters").hasSize(82);
        assertThat(violations).isEmpty();
    }

    // ADR-0014: the rule itself rejects extra clauses and roles that differ from x-roles
    @Test
    void scopeCheckProblem_badExpressions_rejected() throws NoSuchMethodException {
        List<String> roles = List.of("OWNER", "DIRECTOR");

        assertThat(scopeCheckProblem(annotation("exact"), roles)).isNull();
        assertThat(scopeCheckProblem(annotation("orTrue"), roles)).contains("not exactly");
        assertThat(scopeCheckProblem(annotation("andRole"), roles)).contains("not exactly");
        assertThat(scopeCheckProblem(annotation("ownerOnly"), roles)).contains("!= x-roles");
        assertThat(scopeCheckProblem(annotation("extraRole"), roles)).contains("!= x-roles");
        assertThat(scopeCheckProblem(null, roles)).isEqualTo("no @PreAuthorize");
    }

    private static PreAuthorize annotation(String method) throws NoSuchMethodException {
        return Samples.class.getDeclaredMethod(method).getAnnotation(PreAuthorize.class);
    }

    @SuppressWarnings("unused")
    private static final class Samples {
        @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
        void exact() {}

        @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR') or true")
        void orTrue() {}

        @PreAuthorize("hasRole('OWNER') and @establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
        void andRole() {}

        @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER')")
        void ownerOnly() {}

        @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'TEACHER')")
        void extraRole() {}
    }

    // backend/CLAUDE.md: no endpoint is open by default
    @Test
    void controllerMethods_all_havePreAuthorize() {
        assertThat(controllerMethods())
                .filteredOn(
                        method -> !method.getDeclaringClass().getPackageName().startsWith("com.myschool.shared"))
                .allSatisfy(method -> assertThat(method.getAnnotation(PreAuthorize.class))
                        .as(method.getDeclaringClass().getSimpleName() + "." + method.getName())
                        .isNotNull());
    }

    // Design 6.1 (OrganizationProfileArchTest): the organization is always TenantContext.requireTenant()
    @Test
    void organizationProfileService_noUuidParameter() {
        assertThat(Arrays.stream(OrganizationProfileService.class.getDeclaredMethods())
                        .filter(method -> Modifier.isPublic(method.getModifiers()))
                        .flatMap(method -> Arrays.stream(method.getParameterTypes())))
                .doesNotContain(UUID.class);
    }

    /**
     * Null when the expression is exactly {@code @establishmentAccess.can(#establishmentId, <x-roles>)},
     * otherwise what is wrong.
     */
    static String scopeCheckProblem(PreAuthorize preAuthorize, List<String> contractRoles) {
        if (preAuthorize == null) {
            return "no @PreAuthorize";
        }
        if (contractRoles == null) {
            return "not an operation of the contract";
        }
        Matcher matcher = SCOPE_EXPRESSION.matcher(preAuthorize.value().replaceAll("\\s+", ""));
        if (!matcher.matches()) {
            return "expression is not exactly the establishment scope check: " + preAuthorize.value();
        }
        Set<String> roles = Arrays.stream(matcher.group(1).substring(1).split(","))
                .map(role -> role.replace("'", ""))
                .collect(Collectors.toSet());
        return roles.equals(Set.copyOf(contractRoles)) ? null : "roles " + roles + " != x-roles " + contractRoles;
    }

    private static List<Method> controllerMethods() {
        List<Method> methods = new ArrayList<>();
        for (JavaClass javaClass : PRODUCTION) {
            if (!javaClass.isAnnotatedWith(RestController.class)) {
                continue;
            }
            Class<?> type = javaClass.reflect();
            Arrays.stream(type.getDeclaredMethods())
                    .filter(method -> !method.isSynthetic() && !Modifier.isStatic(method.getModifiers()))
                    .filter(method -> !Modifier.isPrivate(method.getModifiers()))
                    .forEach(methods::add);
        }
        return methods;
    }
}
