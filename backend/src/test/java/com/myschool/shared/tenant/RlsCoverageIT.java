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

    /**
     * F-004 ADR-0010: {@code audit_event} has a {@code tenant_id} column but is not a tenant-isolated
     * business table: append from any scope, read only under platform scope, written with JdbcClient.
     */
    private static final String AUDIT_EVENT = "audit_event";

    // AC-3
    @Test
    void tenantTables_all_haveRlsEnabledForcedAndTenantIsolationPolicy() {
        List<String> tenantTables = tenantTables();
        assertThat(tenantTables).contains("membership", "invitation", AUDIT_EVENT);

        for (String table : tenantTables) {
            Map<String, Object> rls = fixture.owner()
                    .sql("SELECT relrowsecurity, relforcerowsecurity FROM pg_class"
                            + " WHERE relname = ? AND relnamespace = 'public'::regnamespace")
                    .param(table)
                    .query()
                    .singleRow();
            assertThat(rls).as(table).containsEntry("relrowsecurity", true).containsEntry("relforcerowsecurity", true);

            if (table.equals(AUDIT_EVENT)) {
                continue; // per-table expectation below
            }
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

    // AC-3 + F-004: the only other policies are the read-only membership self-read (ADR-0009 section 4),
    // the read-only invitation token read (ADR-0011) and the audit append (ADR-0010)
    @Test
    void policies_otherThanTenantIsolation_onlyTheDocumentedExceptions() {
        List<Map<String, Object>> others = fixture.owner()
                .sql("SELECT tablename, policyname, cmd FROM pg_policies"
                        + " WHERE schemaname = 'public' AND policyname <> 'tenant_isolation' ORDER BY tablename")
                .query()
                .listOfRows();

        assertThat(others)
                .containsExactlyInAnyOrder(
                        Map.of("tablename", "membership", "policyname", "membership_self_read", "cmd", "SELECT"),
                        Map.of("tablename", "invitation", "policyname", "invitation_token_read", "cmd", "SELECT"),
                        Map.of("tablename", AUDIT_EVENT, "policyname", "audit_append", "cmd", "INSERT"));
    }

    // F-004 AC-18 / AC-21 / ADR-0010: audit_event: tenant_isolation = SELECT under platform scope only,
    // audit_append = INSERT WITH CHECK (true), nothing else
    @Test
    void auditEvent_policies_platformReadAndAppendOnly() {
        List<Map<String, Object>> policies = fixture.owner()
                .sql("SELECT policyname, cmd, qual, with_check FROM pg_policies"
                        + " WHERE schemaname = 'public' AND tablename = ? ORDER BY policyname")
                .param(AUDIT_EVENT)
                .query()
                .listOfRows();

        assertThat(policies).hasSize(2);
        assertThat(policies.get(0)).containsEntry("policyname", "audit_append").containsEntry("cmd", "INSERT");
        assertThat(policies.get(0).get("with_check")).isEqualTo("true");
        assertThat(policies.get(1))
                .containsEntry("policyname", "tenant_isolation")
                .containsEntry("cmd", "SELECT");
        assertThat((String) policies.get(1).get("qual"))
                .contains("app.platform")
                .doesNotContain("app.tenant_id");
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
            if (table.equals(AUDIT_EVENT)) {
                continue; // written by shared AuditLog with JdbcClient, not an entity (ADR-0010)
            }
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
