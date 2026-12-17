package com.myschool.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.platform.internal.service.OrganizationProfileService;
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
import java.util.UUID;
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
            if (preAuthorize == null || !preAuthorize.value().replace(" ", "").startsWith(SCOPE_CHECK)) {
                violations.add(method.getDeclaringClass().getSimpleName() + "." + method.getName());
            }
        }
        assertThat(scoped).as("parameter names compiled with -parameters").hasSize(20);
        assertThat(violations).isEmpty();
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
