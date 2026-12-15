package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.Membership;
import com.myschool.identity.internal.domain.MembershipRepository;
import com.myschool.identity.internal.domain.Role;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantTestSupport;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

/** AC-5: {@code runAsPlatform} is the only cross-tenant read, requires PLATFORM_ADMIN, is logged. */
@TenantIsolationTest
@ExtendWith(OutputCaptureExtension.class)
@RequiredArgsConstructor
class TenantContextRunAsPlatformIT {

    private final TenantFixture fixture;
    private final TenantContext tenantContext;
    private final MembershipRepository membershipRepository;
    private final JdbcClient jdbcClient;
    private final InvitationRepository invitationRepository;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        TenantTestSupport.clear();
    }

    // AC-5: without PLATFORM_ADMIN it throws, and the attempt is logged as denied
    @Test
    void runAsPlatform_ownerWithoutPlatformAdmin_throwsAccessDeniedAndLogsDenied(CapturedOutput output) {
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(OWNER_A.id().toString(), null, "ROLE_OWNER"));
        TenantTestSupport.bind(TenantScope.tenant(OWNER_A.id(), ORG_A));

        assertThatThrownBy(
                        () -> tenantContext.runAsPlatform("cross-tenant export", () -> membershipRepository.findAll()))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(output.getOut())
                .contains("platform_access userId=" + OWNER_A.id() + " reason=\"cross-tenant export\" outcome=denied")
                .doesNotContain("outcome=started")
                .doesNotContain(OWNER_A.email());
    }

    // AC-5 [VERIFY] Hibernate 7 root tenant: JPA reads return every tenant
    @Test
    void runAsPlatform_platformAdminJpaRead_seesBothTenants() {
        List<UUID> tenants = fixture.asPlatformAdmin(
                "verify root tenant",
                () -> membershipRepository.findAll().stream()
                        .map(Membership::getTenantId)
                        .toList());

        assertThat(tenants).hasSize(5).containsOnly(ORG_A, ORG_B);
    }

    // AC-5: RLS bypass for native SQL too
    @Test
    void runAsPlatform_platformAdminNativeRead_seesBothTenants() {
        List<UUID> tenants = fixture.asPlatformAdmin(
                "native read",
                () -> jdbcClient
                        .sql("SELECT tenant_id FROM membership")
                        .query(UUID.class)
                        .list());

        assertThat(tenants).hasSize(5).containsOnly(ORG_A, ORG_B);
    }

    // AC-5: the bypass ends with the block; the next transaction is tenant-only again
    @Test
    void runAsPlatform_nextTransaction_backToTenantOnly() {
        fixture.asPlatformAdmin("before tenant read", () -> membershipRepository.findAll());

        assertThat(fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("SELECT tenant_id FROM membership")
                                .query(UUID.class)
                                .list()))
                .containsOnly(ORG_A);
        assertThat(fixture.withoutScope(() -> jdbcClient
                        .sql("SELECT count(*) FROM membership")
                        .query(Long.class)
                        .single()))
                .isZero();
    }

    // AC-5: called from inside a tenant transaction, the caller's transaction keeps its tenant settings
    @Test
    void runAsPlatform_insideTenantTransaction_callerKeepsTenantSettings() {
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(
                        PLATFORM_ADMIN.id().toString(), null, TenantContext.PLATFORM_ADMIN_AUTHORITY));

        List<Long> counts = fixture.asTenant(ORG_A, PLATFORM_ADMIN, () -> {
            long platformCount = tenantContext.runAsPlatform(
                    "nested",
                    () -> jdbcClient
                            .sql("SELECT count(*) FROM membership")
                            .query(Long.class)
                            .single());
            long tenantCount = jdbcClient
                    .sql("SELECT count(*) FROM membership")
                    .query(Long.class)
                    .single();
            return List.of(platformCount, tenantCount);
        });

        assertThat(counts).containsExactly(5L, 2L);
    }

    // AC-5: structured platform_access event with user id and reason, never PII
    @Test
    void runAsPlatform_success_logsPlatformAccessEventWithoutPii(CapturedOutput output) {
        fixture.asPlatformAdmin("monthly revenue report", () -> membershipRepository.findAll());

        assertThat(output.getOut())
                .contains("platform_access")
                .contains("userId=" + PLATFORM_ADMIN.id())
                .contains("reason=\"monthly revenue report\"")
                .contains("outcome=started")
                .contains("outcome=ok")
                .doesNotContain(PLATFORM_ADMIN.email())
                .doesNotContain(PLATFORM_ADMIN.displayName());
    }

    // AC-5: failures are logged with outcome=error and the scope is restored
    @Test
    void runAsPlatform_actionFails_logsErrorOutcome(CapturedOutput output) {
        assertThatThrownBy(() -> fixture.asPlatformAdmin("failing job", () -> {
                    throw new IllegalStateException("boom");
                }))
                .isInstanceOf(IllegalStateException.class);

        assertThat(output.getOut()).contains("reason=\"failing job\" outcome=error");
        assertThat(tenantContext.isPlatform()).isFalse();
    }

    // ------------------------------------------------------------------ F-004 AC-20 / ADR-0011

    // AC-20: success -> started + ok rows (platform scope, reason, actor), in addition to the log line
    @Test
    void runAsPlatform_success_auditsStartedThenOk(CapturedOutput output) {
        fixture.asPlatformAdmin("monthly revenue report", () -> membershipRepository.findAll());

        assertThat(fixture.auditRows("platform.access"))
                .extracting(row -> row.get("outcome"))
                .containsExactly("started", "ok");
        assertThat(fixture.auditRows("platform.access"))
                .allSatisfy(row -> assertThat(row)
                        .containsEntry("platform_scope", true)
                        .containsEntry("reason", "monthly revenue report")
                        .containsEntry("actor_user_id", PLATFORM_ADMIN.id())
                        .containsEntry("tenant_id", null));
        assertThat(output.getOut()).contains("outcome=ok");
    }

    // AC-20: failure -> started + error (code server.error), even though the action rolled back
    @Test
    void runAsPlatform_failure_auditsStartedThenError() {
        assertThatThrownBy(() -> fixture.asPlatformAdmin("failing job", () -> {
                    throw new IllegalStateException("boom");
                }))
                .isInstanceOf(IllegalStateException.class);

        assertThat(fixture.auditRows("platform.access"))
                .extracting(row -> row.get("outcome") + ":" + row.get("error_code"))
                .containsExactly("started:null", "error:server.error");
    }

    // AC-20: no role -> one denied row with the caller as actor
    @Test
    void runAsPlatform_owner_auditsDenied() {
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(OWNER_A.id().toString(), null, "ROLE_OWNER"));
        TenantTestSupport.bind(TenantScope.tenant(OWNER_A.id(), ORG_A));

        assertThatThrownBy(() -> tenantContext.runAsPlatform("cross-tenant export", () -> null))
                .isInstanceOf(AccessDeniedException.class);

        assertThat(fixture.auditRows("platform.access"))
                .singleElement()
                .satisfies(row -> assertThat(row)
                        .containsEntry("outcome", "denied")
                        .containsEntry("actor_user_id", OWNER_A.id())
                        .containsEntry("error_code", "auth.forbidden"));
    }

    // ADR-0011 4.1: tenant-confined writes as platform admin; sees only that tenant; audited with it
    @Test
    void runAsPlatformInTenant_platformAdmin_writesAndSeesOnlyThatTenant() {
        authenticateAdmin();

        List<UUID> seen = tenantContext.runAsPlatformInTenant(ORG_B, "invite owner", () -> {
            invitationRepository.saveAndFlush(Invitation.builder()
                    .email("x@example.tn")
                    .role(Role.OWNER)
                    .language("fr")
                    .tokenHash(InvitationFixture.hash("t"))
                    .status(InvitationStatus.PENDING)
                    .expiresAt(java.time.Instant.now().plusSeconds(60))
                    .sentCount(1)
                    .lastSentAt(java.time.Instant.now())
                    .build());
            return jdbcClient
                    .sql("SELECT DISTINCT tenant_id FROM membership")
                    .query(UUID.class)
                    .list();
        });

        assertThat(seen).containsExactly(ORG_B);
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT tenant_id, created_by FROM invitation")
                        .query()
                        .singleRow()))
                .containsEntry("tenant_id", ORG_B)
                .containsEntry("created_by", PLATFORM_ADMIN.id());
        assertThat(fixture.auditRows("platform.access"))
                .extracting(row -> row.get("outcome") + ":" + row.get("tenant_id"))
                .containsExactly("started:" + ORG_B, "ok:" + ORG_B);
    }

    // ADR-0011 4.1: no RLS bypass inside: a write into another tenant is refused by WITH CHECK
    @Test
    void runAsPlatformInTenant_writeIntoOtherTenant_rejected() {
        authenticateAdmin();

        assertThatThrownBy(() -> tenantContext.runAsPlatformInTenant(
                        ORG_B,
                        "invite owner",
                        () -> jdbcClient
                                .sql("INSERT INTO invitation (tenant_id, email, role, language, token_hash, expires_at,"
                                        + " last_sent_at) VALUES (?, 'x@example.tn', 'OWNER', 'fr', ?, now(), now())")
                                .params(ORG_A, InvitationFixture.hash("u"))
                                .update()))
                .hasStackTraceContaining("row-level security");
    }

    // ADR-0011 4.1: requires PLATFORM_ADMIN
    @Test
    void runAsPlatformInTenant_owner_accessDenied() {
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(OWNER_A.id().toString(), null, "ROLE_OWNER"));
        TenantTestSupport.bind(TenantScope.tenant(OWNER_A.id(), ORG_A));

        assertThatThrownBy(() -> tenantContext.runAsPlatformInTenant(ORG_B, "invite owner", () -> null))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(fixture.auditRows("platform.access"))
                .singleElement()
                .satisfies(row -> assertThat(row).containsEntry("tenant_id", ORG_B));
    }

    private void authenticateAdmin() {
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(
                        PLATFORM_ADMIN.id().toString(), null, TenantContext.PLATFORM_ADMIN_AUTHORITY));
        TenantTestSupport.bind(TenantScope.user(PLATFORM_ADMIN.id()));
    }
}
