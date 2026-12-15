package com.myschool.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.myschool.shared.tenant.TenantContext;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

/**
 * F-004 AC-20 / ADR-0011 section 1: {@code runInTenant} (tenant entry without role check) is called
 * only by identity's invitation package; any new caller is an ADR-level change.
 */
class TenantEntryArchTest {

    private static final JavaClasses PRODUCTION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.myschool");

    // AC-20
    @Test
    void runInTenant_callers_onlyInvitationPackage() {
        noClasses()
                .that()
                .resideOutsideOfPackage("com.myschool.identity.internal.invitation..")
                .and()
                .doNotHaveFullyQualifiedName(TenantContext.class.getName())
                .should()
                .callMethod(TenantContext.class, "runInTenant", UUID.class, String.class, Supplier.class)
                .check(PRODUCTION);
    }
}
