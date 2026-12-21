package com.myschool.architecture;

import static com.tngtech.archunit.core.domain.JavaCall.Predicates.target;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.assignableTo;
import static com.tngtech.archunit.core.domain.properties.HasName.Predicates.name;
import static com.tngtech.archunit.core.domain.properties.HasOwner.Predicates.With.owner;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.StudentRepository;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

/**
 * F-102 design 14 risk 1 / ADR-0014 §1b: the student services load students and families only through the
 * scoped loader ({@code StudentAccess}), never with a bare {@code findById}. Exception: {@code StudentApiService}
 * (the public API for other modules, which check scope themselves).
 */
class StudentRepositoryAccessArchTest {

    private static final JavaClasses PRODUCTION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.myschool");

    @Test
    void studentServices_neverCallFindByIdOnStudentOrFamilyRepository() {
        noClasses()
                .that()
                .resideInAPackage("com.myschool.student.internal.service..")
                .and()
                .doNotHaveSimpleName("StudentApiService")
                .should()
                .callMethodWhere(target(name("findById"))
                        .and(target(
                                owner(assignableTo(StudentRepository.class).or(assignableTo(FamilyRepository.class))))))
                .check(PRODUCTION);
    }

    // the rule is not vacuous: StudentApiService does call findById
    @Test
    void studentApiService_callsFindById() {
        org.assertj.core.api.Assertions.assertThat(
                        PRODUCTION
                                .get("com.myschool.student.internal.service.StudentApiService")
                                .getMethodCallsFromSelf()
                                .stream()
                                .anyMatch(call -> call.getName().equals("findById")))
                .isTrue();
    }
}
