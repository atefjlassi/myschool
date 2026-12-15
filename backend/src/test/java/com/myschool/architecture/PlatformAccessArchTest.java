package com.myschool.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.myschool.shared.tenant.TenantContext;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

/** AC-5 / ADR-0002: cross-tenant access ({@code runAsPlatform}) only from the platform module. */
class PlatformAccessArchTest {

    private static final JavaClasses PRODUCTION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.myschool");

    // AC-5
    @Test
    void runAsPlatform_callers_onlyInPlatformModule() {
        noClasses()
                .that()
                .resideOutsideOfPackage("com.myschool.platform..")
                .and()
                .doNotHaveFullyQualifiedName(TenantContext.class.getName())
                .should()
                .callMethod(TenantContext.class, "runAsPlatform", String.class, Supplier.class)
                .orShould()
                .callMethod(TenantContext.class, "runAsPlatform", String.class, Runnable.class)
                .check(PRODUCTION);
    }
}
