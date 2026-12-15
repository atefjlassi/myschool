package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.identity.internal.domain.Membership;
import com.myschool.identity.internal.domain.MembershipRepository;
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
}
