package com.myschool.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.myschool.identity.internal.security.TenantResolutionFilter;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.tenant.TenantContextTaskDecorator;
import com.myschool.shared.tenant.TenantScope;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

/**
 * AC-5 / design 4.1: only the request filter, the async task decorator and {@code runAsPlatform}
 * bind the tenant scope. Tests bind through {@code TenantTestSupport}.
 */
class TenantContextBindingArchTest {

    private static final JavaClasses PRODUCTION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.myschool");

    // AC-5
    @Test
    void tenantContextHolder_binding_onlyFromAllowedClasses() {
        noClasses()
                .that()
                .doNotHaveFullyQualifiedName(TenantResolutionFilter.class.getName())
                .and()
                .doNotHaveFullyQualifiedName(TenantContextTaskDecorator.class.getName())
                .and()
                .doNotHaveFullyQualifiedName(TenantContext.class.getName())
                .and()
                .doNotHaveFullyQualifiedName(TenantContextHolder.class.getName())
                .should()
                .callMethod(TenantContextHolder.class, "bind", TenantScope.class)
                .orShould()
                .callMethod(TenantContextHolder.class, "restore", TenantScope.class)
                .orShould()
                .callMethod(TenantContextHolder.class, "clear")
                .check(PRODUCTION);
    }
}
