package com.myschool.shared.tenant;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.TestcontainersConfiguration;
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

    /**
     * F-006 design 2.2 / ADR-0013 section 5: {@code account_binding_tenant} has a {@code tenant_id} column
     * but is global bookkeeping maintained only by a SECURITY DEFINER trigger: RLS enabled, NOT forced,
     * zero policies, no privilege for the app role, no entity (checked below and in
     * AccountBindingPrivilegesIT).
     */
    private static final String ACCOUNT_BINDING_TENANT = "account_binding_tenant";

    /**
     * F-102 design 3.4: {@code used_matricule} is tenant-isolated (RLS + tenant_isolation) but insert-only
     * bookkeeping written with JdbcClient by {@code MatriculeSequencer}: no entity, no updated_at/updated_by/version
     * (documented exception, like audit_event).
     */
    private static final String USED_MATRICULE = "used_matricule";

    /**
     * F-107 / ADR-0028: {@code staff_access_event} is tenant-isolated but insert-only, written with JdbcClient by
     * {@code StaffAccessEvents}: no entity, no updated_at/updated_by/version, like audit_event.
     */
    private static final String STAFF_ACCESS_EVENT = "staff_access_event";

    // AC-3
    @Test
    void tenantTables_all_haveRlsEnabledForcedAndTenantIsolationPolicy() {
        List<String> tenantTables = tenantTables();
        assertThat(tenantTables)
                .contains(
                        "membership",
                        "invitation",
                        AUDIT_EVENT,
                        ACCOUNT_BINDING_TENANT,
                        // F-102
                        "family",
                        "guardian",
                        "student",
                        "student_numbering",
                        USED_MATRICULE,
                        // F-105
                        "payment",
                        "payment_means",
                        "payment_means_status",
                        "payment_allocation",
                        "credit_use",
                        "refund",
                        "refund_line",
                        "receipt_counter",
                        "receipt",
                        // F-107
                        STAFF_ACCESS_EVENT,
                        // F-201
                        "subject",
                        "level_subject",
                        "teacher_class_subject");

        for (String table : tenantTables) {
            if (table.equals(ACCOUNT_BINDING_TENANT)) {
                continue; // documented exception, see accountBindingTenant_exception_noAppAccessNoEntity
            }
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
    // the read-only invitation token read (ADR-0011), the audit append (ADR-0010) and the F-102 audit tenant
    // read (ADR-0010 amendment 2026-12-20)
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
                        Map.of("tablename", AUDIT_EVENT, "policyname", "audit_append", "cmd", "INSERT"),
                        Map.of("tablename", AUDIT_EVENT, "policyname", "audit_tenant_read", "cmd", "SELECT"));
    }

    // F-004 AC-18 / AC-21 / ADR-0010: audit_event: tenant_isolation = SELECT under platform scope only,
    // audit_append = INSERT WITH CHECK (true); F-102 (ADR-0010 amendment): audit_tenant_read = SELECT of the
    // current tenant's non-platform rows; nothing else
    @Test
    void auditEvent_policies_platformReadTenantReadAndAppendOnly() {
        List<Map<String, Object>> policies = fixture.owner()
                .sql("SELECT policyname, cmd, qual, with_check FROM pg_policies"
                        + " WHERE schemaname = 'public' AND tablename = ? ORDER BY policyname")
                .param(AUDIT_EVENT)
                .query()
                .listOfRows();

        assertThat(policies).hasSize(3);
        assertThat(policies.get(0)).containsEntry("policyname", "audit_append").containsEntry("cmd", "INSERT");
        assertThat(policies.get(0).get("with_check")).isEqualTo("true");
        assertThat(policies.get(1))
                .containsEntry("policyname", "audit_tenant_read")
                .containsEntry("cmd", "SELECT");
        assertThat((String) policies.get(1).get("qual"))
                .contains("platform_scope", "app.tenant_id", "NULLIF")
                .doesNotContain("app.platform");
        assertThat(policies.get(1).get("with_check")).isNull();
        assertThat(policies.get(2))
                .containsEntry("policyname", "tenant_isolation")
                .containsEntry("cmd", "SELECT");
        assertThat((String) policies.get(2).get("qual"))
                .contains("app.platform")
                .doesNotContain("app.tenant_id");
    }

    // F-006 AC-5: the only tenant_id table without tenant_isolation: RLS on but not forced, zero policies,
    // no app-role privilege at all, not mapped by any entity
    @Test
    void accountBindingTenant_exception_noAppAccessNoEntity() {
        assertThat(fixture.owner()
                        .sql("SELECT relrowsecurity, relforcerowsecurity FROM pg_class"
                                + " WHERE relname = ? AND relnamespace = 'public'::regnamespace")
                        .param(ACCOUNT_BINDING_TENANT)
                        .query()
                        .singleRow())
                .containsEntry("relrowsecurity", true)
                .containsEntry("relforcerowsecurity", false);
        assertThat(fixture.owner()
                        .sql("SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = ?")
                        .param(ACCOUNT_BINDING_TENANT)
                        .query(Long.class)
                        .single())
                .isZero();
        for (String privilege : List.of("SELECT", "INSERT", "UPDATE", "DELETE")) {
            assertThat(fixture.owner()
                            .sql("SELECT has_table_privilege(?, ?, ?)")
                            .params(TestcontainersConfiguration.APP_USER, ACCOUNT_BINDING_TENANT, privilege)
                            .query(Boolean.class)
                            .single())
                    .as(privilege)
                    .isFalse();
        }
        assertThat(entityManagerFactory.getMetamodel().getEntities().stream()
                        .map(EntityType::getJavaType)
                        .filter(type -> type.isAnnotationPresent(Table.class))
                        .map(type -> type.getAnnotation(Table.class).name()))
                .doesNotContain(ACCOUNT_BINDING_TENANT, "account_binding");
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
            if (table.equals(ACCOUNT_BINDING_TENANT)) {
                continue; // maintained by a trigger only, never an entity (F-006)
            }
            if (table.equals(USED_MATRICULE)) {
                continue; // insert-only registry written with JdbcClient (F-102 design 3.4)
            }
            if (table.equals(STAFF_ACCESS_EVENT)) {
                continue; // insert-only history written with JdbcClient (ADR-0028)
            }
            if (table.equals("installment")) {
                continue; // written in batches by InstallmentStore, which filters tenant_id itself (ADR-0017)
            }
            if (table.equals("payment_allocation")) {
                continue; // written in batches by AllocationStore, which filters tenant_id itself (ADR-0019)
            }
            if (table.startsWith("opening_balance")) {
                continue; // written in batches by OpeningBalanceStore, which filters tenant_id itself (ADR-0030)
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
