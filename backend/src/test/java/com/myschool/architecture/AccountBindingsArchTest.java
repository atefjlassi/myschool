package com.myschool.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.myschool.identity.internal.domain.AccountBindings;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

/**
 * F-006 / ADR-0013 section 5: {@code account_binding_allows} is an exception to ADR-0009 section 4 (one
 * cross-tenant bit). Its only callers are the invitation flows; any other caller needs an ADR amendment.
 */
class AccountBindingsArchTest {

    private static final JavaClasses PRODUCTION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.myschool");

    @Test
    void accountBindings_callers_onlyInvitations() {
        noClasses()
                .that()
                .resideOutsideOfPackage("com.myschool.identity.internal.invitation..")
                .and()
                .doNotHaveFullyQualifiedName(AccountBindings.class.getName())
                .should()
                .dependOnClassesThat()
                .haveFullyQualifiedName(AccountBindings.class.getName())
                .check(PRODUCTION);
    }
}
