package com.myschool.shared.tenant;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.Table;
import jakarta.persistence.metamodel.EntityType;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.Test;

/**
 * AC-3 / ADR-0009: every table with a {@code tenant_id} column has RLS enabled + forced and the
 * {@code tenant_isolation} policy (USING + WITH CHECK), and is mapped by a {@link TenantAwareEntity}.
 * New tenant-owned tables are covered automatically.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class RlsCoverageIT {

    private final TenantFixture fixture;
    private final EntityManagerFactory entityManagerFactory;

    // AC-3
    @Test
    void tenantTables_all_haveRlsEnabledForcedAndTenantIsolationPolicy() {
        List<String> tenantTables = tenantTables();
        assertThat(tenantTables).contains("membership");

        for (String table : tenantTables) {
            Map<String, Object> rls = fixture.owner()
                    .sql("SELECT relrowsecurity, relforcerowsecurity FROM pg_class"
                            + " WHERE relname = ? AND relnamespace = 'public'::regnamespace")
                    .param(table)
                    .query()
                    .singleRow();
            assertThat(rls).as(table).containsEntry("relrowsecurity", true).containsEntry("relforcerowsecurity", true);

            Map<String, Object> policy = fixture.owner()
                    .sql("SELECT cmd, permissive, qual, with_check FROM pg_policies"
                            + " WHERE schemaname = 'public' AND tablename = ? AND policyname = 'tenant_isolation'")
                    .param(table)
                    .query()
                    .singleRow();
            assertThat(policy).as(table).containsEntry("cmd", "ALL").containsEntry("permissive", "PERMISSIVE");
            assertThat((String) policy.get("qual")).as(table).contains("app.tenant_id", "NULLIF", "app.platform");
            assertThat((String) policy.get("with_check")).as(table).contains("app.tenant_id", "NULLIF", "app.platform");
        }
    }

    // AC-3: the only other policy is the read-only membership self-read (ADR-0009 section 4)
    @Test
    void policies_otherThanTenantIsolation_onlyMembershipSelfReadForSelect() {
        List<Map<String, Object>> others = fixture.owner()
                .sql("SELECT tablename, policyname, cmd FROM pg_policies"
                        + " WHERE schemaname = 'public' AND policyname <> 'tenant_isolation'")
                .query()
                .listOfRows();

        assertThat(others)
                .containsExactly(
                        Map.of("tablename", "membership", "policyname", "membership_self_read", "cmd", "SELECT"));
    }

    // AC-1 (database side): every table with tenant_id is mapped by a TenantAwareEntity
    @Test
    void tenantTables_all_mappedByTenantAwareEntity() {
        Map<String, Class<?>> entitiesByTable = entityManagerFactory.getMetamodel().getEntities().stream()
                .map(EntityType::getJavaType)
                .filter(type -> type.isAnnotationPresent(Table.class))
                .collect(
                        Collectors.toMap(type -> type.getAnnotation(Table.class).name(), Function.identity()));

        for (String table : tenantTables()) {
            assertThat(entitiesByTable).as("entity for " + table).containsKey(table);
            assertThat(TenantAwareEntity.class).as(table).isAssignableFrom(entitiesByTable.get(table));
        }
    }

    private List<String> tenantTables() {
        return fixture.owner()
                .sql("SELECT table_name FROM information_schema.columns"
                        + " WHERE table_schema = 'public' AND column_name = 'tenant_id' ORDER BY table_name")
                .query(String.class)
                .list();
    }
}
