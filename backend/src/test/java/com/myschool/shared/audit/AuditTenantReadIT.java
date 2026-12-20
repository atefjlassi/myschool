package com.myschool.shared.audit;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.tenant.TenantMissingException;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-102 design 3.5 / 7.3 / ADR-0010 amendment: the {@code audit_tenant_read} policy lets a tenant read its own
 * non-platform events only, and {@link AuditQuery#forTarget} returns one record's events (target, or context
 * for a family's guardians), newest first, filtered by outcome, tenant bound explicitly. The context columns
 * are written by {@link AuditLog}.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AuditTenantReadIT {

    private static final Set<AuditOutcome> SHOWN = EnumSet.of(AuditOutcome.OK, AuditOutcome.DENIED);

    private final TenantFixture fixture;
    private final AuditQuery auditQuery;
    private final AuditLog auditLog;
    private final JdbcClient jdbcClient;

    private final UUID student = UUID.randomUUID();
    private final UUID family = UUID.randomUUID();
    private final UUID guardian = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        fixture.reset();
        insert(ORG_A, false, "student.created", "STUDENT", student, null, null, "ok", 1);
        insert(ORG_A, false, "student.viewed", "STUDENT", student, null, null, "ok", 2);
        insert(ORG_A, false, "student.deleted", "STUDENT", student, null, null, "denied", 3);
        insert(ORG_A, false, "student.updated", "STUDENT", student, null, null, "error", 4);
        // support access inside tenant A: platform scope, never shown to the tenant
        insert(ORG_A, true, "student.viewed", "STUDENT", student, null, null, "ok", 5);
        insert(ORG_A, false, "family.created", "FAMILY", family, "FAMILY", family, "ok", 6);
        insert(ORG_A, false, "guardian.deleted", "GUARDIAN", guardian, "FAMILY", family, "ok", 7);
        // tenant B, same target id (cannot happen with real ids; proves the tenant filter)
        insert(ORG_B, false, "student.viewed", "STUDENT", student, null, null, "ok", 8);
    }

    // ADR-0010 amendment: native read as tenant A = A's non-platform rows only; B sees only B's
    @Test
    void nativeSelect_tenantScope_ownNonPlatformRowsOnly() {
        assertThat(fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("SELECT count(*) FROM audit_event")
                                .query(Long.class)
                                .single()))
                .isEqualTo(6);
        assertThat(fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("SELECT count(*) FROM audit_event WHERE platform_scope OR tenant_id <> ?")
                                .param(ORG_A)
                                .query(Long.class)
                                .single()))
                .isZero();
        assertThat(fixture.asTenant(
                        ORG_B,
                        OWNER_B,
                        () -> jdbcClient
                                .sql("SELECT count(*) FROM audit_event")
                                .query(Long.class)
                                .single()))
                .isEqualTo(1);
        // without a tenant (user scope only) nothing is readable
        assertThat(fixture.asUserWithoutTenant(
                        OWNER_A,
                        () -> jdbcClient
                                .sql("SELECT count(*) FROM audit_event")
                                .query(Long.class)
                                .single()))
                .isZero();
    }

    // AC-33: a student's history = its ok/denied events, newest first, no error, no platform event
    @Test
    void forTarget_student_okAndDeniedNewestFirst() {
        AuditPage page = fixture.asTenant(
                ORG_A, OWNER_A, () -> auditQuery.forTarget(AuditTarget.of("STUDENT", student), SHOWN, 0, 20));

        assertThat(page.totalElements()).isEqualTo(3);
        assertThat(page.content())
                .extracting(AuditRecord::action)
                .containsExactly("student.deleted", "student.viewed", "student.created");
        assertThat(page.content())
                .allSatisfy(record -> assertThat(record.platformScope()).isFalse());
    }

    // design 7.3: a family's history includes its guardians' events (context), removed guardians included
    @Test
    void forTarget_familyWithParts_familyAndGuardianEvents() {
        AuditPage withParts = fixture.asTenant(
                ORG_A, OWNER_A, () -> auditQuery.forTarget(AuditTarget.withParts("FAMILY", family), SHOWN, 0, 20));
        AuditPage targetOnly = fixture.asTenant(
                ORG_A, OWNER_A, () -> auditQuery.forTarget(AuditTarget.of("FAMILY", family), SHOWN, 0, 20));

        assertThat(withParts.content())
                .extracting(AuditRecord::action, AuditRecord::contextType)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("guardian.deleted", "FAMILY"),
                        org.assertj.core.groups.Tuple.tuple("family.created", "FAMILY"));
        assertThat(targetOnly.content()).extracting(AuditRecord::action).containsExactly("family.created");
    }

    // AC-29: tenant B never reads A's events for the same target; paging works
    @Test
    void forTarget_otherTenantAndPaging() {
        assertThat(fixture.asTenant(
                                ORG_B,
                                OWNER_B,
                                () -> auditQuery.forTarget(AuditTarget.of("STUDENT", student), SHOWN, 0, 20))
                        .content())
                .extracting(AuditRecord::tenantId)
                .containsExactly(ORG_B);
        AuditPage second = fixture.asTenant(
                ORG_A, OWNER_A, () -> auditQuery.forTarget(AuditTarget.of("STUDENT", student), SHOWN, 1, 2));
        assertThat(second.content()).extracting(AuditRecord::action).containsExactly("student.created");
        assertThat(second.totalPages()).isEqualTo(2);
    }

    // ADR-0010 amendment: no tenant -> refused, even under platform scope (that is AuditQuery.page)
    @Test
    void forTarget_noTenant_tenantMissing() {
        assertThatThrownBy(() -> fixture.withoutScope(
                        () -> auditQuery.forTarget(AuditTarget.of("STUDENT", student), SHOWN, 0, 20)))
                .isInstanceOf(TenantMissingException.class);
        assertThatThrownBy(() -> fixture.asPlatformAdmin(
                        "test", () -> auditQuery.forTarget(AuditTarget.of("STUDENT", student), SHOWN, 0, 20)))
                .isInstanceOf(TenantMissingException.class);
    }

    // design 3.5: AuditLog writes the context columns
    @Test
    void record_withContext_columnsWritten() {
        UUID removed = UUID.randomUUID();
        fixture.asTenant(ORG_A, OWNER_A, () -> {
            auditLog.record(AuditEntry.builder("guardian.deleted")
                    .tenantId(ORG_A)
                    .target("GUARDIAN", removed)
                    .context("FAMILY", family)
                    .build());
            return null;
        });

        assertThat(fixture.auditRows("guardian.deleted"))
                .filteredOn(row -> removed.equals(row.get("target_id")))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("context_type", "FAMILY")
                        .containsEntry("context_id", family)
                        .containsEntry("platform_scope", false));
    }

    private void insert(
            UUID tenantId,
            boolean platformScope,
            String action,
            String targetType,
            UUID targetId,
            String contextType,
            UUID contextId,
            String outcome,
            int second) {
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO audit_event (id, occurred_at, actor_type, actor_user_id, platform_scope, tenant_id,"
                        + " action, target_type, target_id, context_type, context_id, outcome)"
                        + " VALUES (?, ?, 'USER', ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                .params(
                        UUID.randomUUID(),
                        Timestamp.from(Instant.parse("2026-12-20T10:00:00Z").plusSeconds(second)),
                        OWNER_A.id(),
                        platformScope,
                        tenantId,
                        action,
                        targetType,
                        targetId,
                        contextType,
                        contextId,
                        outcome)
                .update());
    }
}
