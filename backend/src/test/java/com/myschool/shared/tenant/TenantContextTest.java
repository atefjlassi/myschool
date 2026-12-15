package com.myschool.shared.tenant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.audit.AuditOutcome;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

class TenantContextTest {

    private static final UUID USER = UUID.randomUUID();
    private static final UUID TENANT = UUID.randomUUID();

    private final PlatformTransactionManager transactionManager = mock(PlatformTransactionManager.class);
    private final AuditLog auditLog = mock(AuditLog.class);
    private final TenantContext tenantContext = new TenantContext(transactionManager, auditLog);

    @AfterEach
    void tearDown() {
        TenantContextHolder.clear();
        SecurityContextHolder.clearContext();
    }

    @Test
    void requireTenant_noScope_throwsTenantMissing() {
        assertThatThrownBy(tenantContext::requireTenant)
                .isInstanceOf(TenantMissingException.class)
                .hasFieldOrPropertyWithValue("code", "tenant.missing");
    }

    @Test
    void currentTenant_boundScope_returnsTenantAndUser() {
        TenantContextHolder.bind(TenantScope.tenant(USER, TENANT));

        assertThat(tenantContext.currentTenant()).contains(TENANT);
        assertThat(tenantContext.currentUserId()).contains(USER);
        assertThat(tenantContext.isPlatform()).isFalse();
    }

    // AC-5: calling it without PLATFORM_ADMIN throws
    @Test
    void runAsPlatform_notAuthenticated_throwsAccessDenied() {
        assertThatThrownBy(() -> tenantContext.runAsPlatform("audit", () -> "x"))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(transactionManager);
    }

    // AC-5
    @Test
    void runAsPlatform_ownerRole_throwsAccessDenied() {
        authenticate("ROLE_OWNER");

        assertThatThrownBy(() -> tenantContext.runAsPlatform("audit", () -> "x"))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(transactionManager);
    }

    @Test
    void runAsPlatform_blankReason_throwsIllegalArgument() {
        authenticate(TenantContext.PLATFORM_ADMIN_AUTHORITY);

        assertThatThrownBy(() -> tenantContext.runAsPlatform(" ", () -> "x"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> tenantContext.runAsPlatform("x".repeat(201), () -> "x"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // AC-5: platform scope inside a REQUIRES_NEW transaction, previous scope restored afterwards
    @Test
    void runAsPlatform_platformAdmin_runsInNewTransactionWithPlatformScopeThenRestores() {
        authenticate(TenantContext.PLATFORM_ADMIN_AUTHORITY);
        TenantContextHolder.bind(TenantScope.tenant(USER, TENANT));
        given(transactionManager.getTransaction(any())).willReturn(new SimpleTransactionStatus());
        AtomicReference<TenantScope> inside = new AtomicReference<>();

        String result = tenantContext.runAsPlatform("monthly report", () -> {
            inside.set(TenantContextHolder.get());
            return "done";
        });

        assertThat(result).isEqualTo("done");
        assertThat(inside.get()).isEqualTo(new TenantScope(USER, null, true));
        assertThat(TenantContextHolder.get()).isEqualTo(TenantScope.tenant(USER, TENANT));
        ArgumentCaptor<TransactionDefinition> definition = ArgumentCaptor.forClass(TransactionDefinition.class);
        verify(transactionManager).getTransaction(definition.capture());
        assertThat(definition.getValue().getPropagationBehavior())
                .isEqualTo(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    // AC-5: the bypass cannot outlive the block, even on failure
    @Test
    void runAsPlatform_actionFails_restoresPreviousScope() {
        authenticate(TenantContext.PLATFORM_ADMIN_AUTHORITY);
        TenantContextHolder.bind(TenantScope.user(USER));
        given(transactionManager.getTransaction(any())).willReturn(new SimpleTransactionStatus());

        assertThatThrownBy(() -> tenantContext.runAsPlatform("fails", () -> {
                    throw new IllegalStateException("boom");
                }))
                .isInstanceOf(IllegalStateException.class);
        assertThat(TenantContextHolder.get()).isEqualTo(TenantScope.user(USER));
    }

    // F-004 AC-20: denied, started, ok are written independently, in that order
    @Test
    void runAsPlatform_platformAdmin_auditsStartedThenOk() {
        authenticate(TenantContext.PLATFORM_ADMIN_AUTHORITY);
        given(transactionManager.getTransaction(any())).willReturn(new SimpleTransactionStatus());

        tenantContext.runAsPlatform("monthly report", () -> "done");

        ArgumentCaptor<AuditEntry> entries = ArgumentCaptor.forClass(AuditEntry.class);
        verify(auditLog, times(2)).recordIndependently(entries.capture());
        assertThat(entries.getAllValues())
                .extracting(AuditEntry::action, AuditEntry::outcome, AuditEntry::reason)
                .containsExactly(
                        tuple("platform.access", AuditOutcome.STARTED, "monthly report"),
                        tuple("platform.access", AuditOutcome.OK, "monthly report"));
    }

    // F-004 AC-20
    @Test
    void runAsPlatform_ownerRole_auditsDenied() {
        authenticate("ROLE_OWNER");

        assertThatThrownBy(() -> tenantContext.runAsPlatform("audit", () -> "x"))
                .isInstanceOf(AccessDeniedException.class);

        ArgumentCaptor<AuditEntry> entry = ArgumentCaptor.forClass(AuditEntry.class);
        verify(auditLog).recordIndependently(entry.capture());
        assertThat(entry.getValue().outcome()).isEqualTo(AuditOutcome.DENIED);
        assertThat(entry.getValue().errorCode()).isEqualTo("auth.forbidden");
    }

    // F-004 design 4.1: target tenant bound without RLS bypass, platformEntry marked, tenant audited
    @Test
    void runAsPlatformInTenant_platformAdmin_bindsTenantWithoutBypass() {
        authenticate(TenantContext.PLATFORM_ADMIN_AUTHORITY);
        TenantContextHolder.bind(TenantScope.user(USER));
        given(transactionManager.getTransaction(any())).willReturn(new SimpleTransactionStatus());
        AtomicReference<TenantScope> inside = new AtomicReference<>();

        tenantContext.runAsPlatformInTenant(TENANT, "invite owner", () -> {
            inside.set(TenantContextHolder.get());
            return null;
        });

        assertThat(inside.get()).isEqualTo(new TenantScope(USER, TENANT, false, true));
        assertThat(TenantContextHolder.get()).isEqualTo(TenantScope.user(USER));
        ArgumentCaptor<AuditEntry> entries = ArgumentCaptor.forClass(AuditEntry.class);
        verify(auditLog, times(2)).recordIndependently(entries.capture());
        assertThat(entries.getAllValues()).extracting(AuditEntry::tenantId).containsOnly(TENANT);
    }

    // F-004 design 4.1
    @Test
    void runAsPlatformInTenant_owner_throwsAccessDeniedWithTenantAudit() {
        authenticate("ROLE_OWNER");

        assertThatThrownBy(() -> tenantContext.runAsPlatformInTenant(TENANT, "invite", () -> "x"))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(transactionManager);
        ArgumentCaptor<AuditEntry> entry = ArgumentCaptor.forClass(AuditEntry.class);
        verify(auditLog).recordIndependently(entry.capture());
        assertThat(entry.getValue().tenantId()).isEqualTo(TENANT);
        assertThat(entry.getValue().outcome()).isEqualTo(AuditOutcome.DENIED);
    }

    // F-004 design 4.2: no role check, keeps the (possibly absent) user, no bypass, not platform-scoped
    @Test
    void runInTenant_anonymous_bindsTenantKeepsNoUserAndRestores() {
        given(transactionManager.getTransaction(any())).willReturn(new SimpleTransactionStatus());
        AtomicReference<TenantScope> inside = new AtomicReference<>();

        tenantContext.runInTenant(TENANT, "invitation: account setup", () -> {
            inside.set(TenantContextHolder.get());
            return null;
        });

        assertThat(inside.get()).isEqualTo(new TenantScope(null, TENANT, false, false));
        assertThat(TenantContextHolder.get()).isNull();
        verifyNoInteractions(auditLog);
    }

    // F-004 design 4: the Hibernate sentinels are never a target tenant
    @Test
    void runInTenant_sentinelTenant_throwsIllegalArgument() {
        assertThatThrownBy(() -> tenantContext.runInTenant(TenantContext.ROOT, "x", () -> "x"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> tenantContext.runInTenant(TenantContext.NO_TENANT, "x", () -> "x"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private static void authenticate(String authority) {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("user", null, authority));
    }
}
