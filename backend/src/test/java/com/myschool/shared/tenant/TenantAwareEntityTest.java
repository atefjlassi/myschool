package com.myschool.shared.tenant;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.domain.Membership;
import com.myschool.shared.domain.AuditedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Version;
import java.lang.reflect.Field;
import java.util.Arrays;
import org.hibernate.annotations.TenantId;
import org.junit.jupiter.api.Test;

class TenantAwareEntityTest {

    // AC-1: tenantId is the Hibernate @TenantId, column tenant_id, never updatable
    @Test
    void tenantId_mapping_isHibernateTenantIdNotUpdatable() throws NoSuchFieldException {
        Field tenantId = TenantAwareEntity.class.getDeclaredField("tenantId");

        assertThat(tenantId.isAnnotationPresent(TenantId.class)).isTrue();
        Column column = tenantId.getAnnotation(Column.class);
        assertThat(column.name()).isEqualTo("tenant_id");
        assertThat(column.nullable()).isFalse();
        assertThat(column.updatable()).isFalse();
    }

    // AC-1: the application can never assign the tenant (no setter)
    @Test
    void tenantId_accessors_haveNoSetter() {
        assertThat(Arrays.stream(TenantAwareEntity.class.getMethods()).map(java.lang.reflect.Method::getName))
                .contains("getTenantId")
                .doesNotContain("setTenantId");
    }

    // AC-1: audit fields and @Version come with every tenant-owned entity
    @Test
    void tenantAwareEntity_hierarchy_hasAuditFieldsAndVersion() throws NoSuchFieldException {
        assertThat(AuditedEntity.class).isAssignableFrom(TenantAwareEntity.class);
        assertThat(AuditedEntity.class.getDeclaredField("version").isAnnotationPresent(Version.class))
                .isTrue();
        assertThat(Arrays.stream(AuditedEntity.class.getDeclaredFields()).map(Field::getName))
                .contains("createdAt", "createdBy", "updatedAt", "updatedBy");
    }

    // AC-1: membership is tenant-owned
    @Test
    void membership_type_extendsTenantAwareEntity() {
        assertThat(TenantAwareEntity.class).isAssignableFrom(Membership.class);
    }
}
