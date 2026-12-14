package com.myschool.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.fields;

import com.myschool.shared.tenant.TenantAwareEntity;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaField;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import org.hibernate.annotations.TenantId;
import org.junit.jupiter.api.Test;

/**
 * AC-1: tenant-owned entities extend {@link TenantAwareEntity}. Static half of the check; {@code
 * RlsCoverageIT} checks the database side (every table with {@code tenant_id} is mapped by such an
 * entity and has RLS).
 */
class TenantOwnedEntityArchTest {

    private static final JavaClasses PRODUCTION = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.myschool");

    // AC-1
    @Test
    void entities_withTenantIdColumn_extendTenantAwareEntity() {
        classes()
                .that()
                .areAnnotatedWith(Entity.class)
                .and(mapsTenantIdColumn())
                .should()
                .beAssignableTo(TenantAwareEntity.class)
                .allowEmptyShould(true)
                .check(PRODUCTION);
    }

    // AC-1: the Hibernate tenant discriminator is declared once, in TenantAwareEntity
    @Test
    void tenantIdAnnotation_onlyDeclaredInTenantAwareEntity() {
        fields().that()
                .areAnnotatedWith(TenantId.class)
                .should()
                .beDeclaredIn(TenantAwareEntity.class)
                .check(PRODUCTION);
    }

    // AC-1: entities never declare their own tenant field next to the inherited one
    @Test
    void entities_ownFields_neverMapTenantId() {
        classes()
                .that()
                .areAnnotatedWith(Entity.class)
                .should(new ArchCondition<>("not declare a tenant_id field of their own") {
                    @Override
                    public void check(JavaClass entity, ConditionEvents events) {
                        entity.getFields().stream()
                                .filter(TenantOwnedEntityArchTest::isTenantIdField)
                                .forEach(field -> events.add(SimpleConditionEvent.violated(
                                        entity, entity.getName() + " declares " + field.getName())));
                    }
                })
                .check(PRODUCTION);
    }

    private static com.tngtech.archunit.base.DescribedPredicate<JavaClass> mapsTenantIdColumn() {
        return com.tngtech.archunit.base.DescribedPredicate.describe(
                "map a tenant_id column",
                javaClass -> javaClass.getAllFields().stream().anyMatch(TenantOwnedEntityArchTest::isTenantIdField));
    }

    private static boolean isTenantIdField(JavaField field) {
        if (field.getName().equals("tenantId")) {
            return true;
        }
        return field.tryGetAnnotationOfType(Column.class)
                .map(column -> column.name().equals("tenant_id"))
                .orElse(false);
    }
}
