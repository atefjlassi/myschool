package com.myschool.shared.tenant;

import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.audit.AuditOutcome;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Current user/tenant of the thread (ADR-0002, F-002 design section 4). The tenant comes from the JWT
 * {@code tenant_id} claim, bound per request by identity's {@code TenantResolutionFilter}, except for
 * the two ArchUnit-guarded entry points of ADR-0011 ({@link #runAsPlatformInTenant}, {@link
 * #runInTenant}).
 *
 * <p>No scope bound = no tenant and no user: queries fail closed (Hibernate resolves the
 * {@link #NO_TENANT} sentinel, RLS settings are empty).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class TenantContext {

    /** Hibernate tenant of a session without tenant: never an organization id, matches nothing. */
    public static final UUID NO_TENANT = new UUID(0L, 0L);

    /** Hibernate root tenant: used only inside {@link #runAsPlatform}; the tenant restriction is skipped. */
    public static final UUID ROOT = new UUID(-1L, -1L);

    public static final String PLATFORM_ADMIN_AUTHORITY = "ROLE_PLATFORM_ADMIN";

    static final int MAX_REASON_LENGTH = 200;

    private final PlatformTransactionManager transactionManager;
    private final AuditLog auditLog;

    public Optional<UUID> currentTenant() {
        TenantScope scope = TenantContextHolder.get();
        return scope == null ? Optional.empty() : Optional.ofNullable(scope.tenantId());
    }

    /** @throws TenantMissingException (403 {@code tenant.missing}) when no tenant is active */
    public UUID requireTenant() {
        return currentTenant().orElseThrow(TenantMissingException::new);
    }

    public Optional<UUID> currentUserId() {
        TenantScope scope = TenantContextHolder.get();
        return scope == null ? Optional.empty() : Optional.ofNullable(scope.userId());
    }

    public boolean isPlatform() {
        TenantScope scope = TenantContextHolder.get();
        return scope != null && scope.platform();
    }

    /**
     * The only way to read across tenants (AC-5). Requires {@code PLATFORM_ADMIN}; runs {@code action}
     * in a new transaction with the RLS bypass ({@code app.platform = 'on'}) and the Hibernate root
     * tenant, then restores the previous scope. Writes to tenant-owned entities are not supported (use
     * {@link #runAsPlatformInTenant}).
     *
     * <p>Audited (F-004 AC-20): {@code platform.access} {@code denied}, or {@code started} (committed
     * before the action) then {@code ok}/{@code error}, each in its own transaction; the structured
     * {@code platform_access} log line is kept.
     *
     * @param reason why the cross-tenant access is needed (no personal data, max 200 chars); logged and
     *     audited
     */
    public <T> T runAsPlatform(String reason, Supplier<T> action) {
        TenantScope previous = TenantContextHolder.get();
        UUID userId = previous == null ? null : previous.userId();
        requirePlatformAdmin(userId, null, reason);
        return platformAudited(userId, null, reason, () -> {
            TenantContextHolder.bind(new TenantScope(userId, null, true, true));
            try {
                return inNewTransaction(action);
            } finally {
                TenantContextHolder.restore(previous);
            }
        });
    }

    public void runAsPlatform(String reason, Runnable action) {
        runAsPlatform(reason, () -> {
            action.run();
            return null;
        });
    }

    /**
     * Platform-admin work confined to one tenant (F-004 design 4.1, ADR-0011): requires {@code
     * PLATFORM_ADMIN}, binds {@code tenantId} <em>without</em> the RLS bypass for one new transaction,
     * so the block sees and writes only that tenant (Hibernate stamps {@code tenantId}, RLS {@code WITH
     * CHECK} applies). The caller checks that the organization exists before entering. Audited like
     * {@link #runAsPlatform}, with {@code tenant_id = tenantId}.
     *
     * <p>Allowed callers (ArchUnit {@code PlatformAccessArchTest}): {@code com.myschool.platform..} and
     * {@code com.myschool.identity.internal.invitation..}.
     */
    public <T> T runAsPlatformInTenant(UUID tenantId, String reason, Supplier<T> action) {
        requireTenantId(tenantId);
        TenantScope previous = TenantContextHolder.get();
        UUID userId = previous == null ? null : previous.userId();
        requirePlatformAdmin(userId, tenantId, reason);
        return platformAudited(userId, tenantId, reason, () -> {
            TenantContextHolder.bind(new TenantScope(userId, tenantId, false, true));
            try {
                return inNewTransaction(action);
            } finally {
                TenantContextHolder.restore(previous);
            }
        });
    }

    /**
     * Enters {@code tenantId} for one new transaction <strong>without any role check</strong> (F-004
     * design 4.2, ADR-0011): the caller must already hold a proof of entitlement (in F-004: an
     * invitation token whose hash matched). Keeps the current user (may be null for anonymous public
     * requests). No RLS bypass. Logged as {@code tenant_entry}; its audit trail is the business event
     * written inside.
     *
     * <p>Only caller: {@code com.myschool.identity.internal.invitation..} (ArchUnit {@code
     * TenantEntryArchTest}); any new caller is an ADR-level change.
     */
    public <T> T runInTenant(UUID tenantId, String reason, Supplier<T> action) {
        requireTenantId(tenantId);
        requireReason(reason);
        TenantScope previous = TenantContextHolder.get();
        UUID userId = previous == null ? null : previous.userId();
        log.atInfo()
                .addKeyValue("event", "tenant_entry")
                .addKeyValue("userId", userId)
                .addKeyValue("tenantId", tenantId)
                .addKeyValue("reason", reason)
                .log("tenant_entry userId={} tenantId={} reason=\"{}\"", userId, tenantId, reason);
        TenantContextHolder.bind(new TenantScope(userId, tenantId, false, false));
        try {
            return inNewTransaction(action);
        } finally {
            TenantContextHolder.restore(previous);
        }
    }

    private void requirePlatformAdmin(UUID userId, UUID tenantId, String reason) {
        if (!isPlatformAdmin()) {
            logPlatformAccess(userId, reason, "denied");
            auditLog.recordIndependently(
                    platformAccess(tenantId, reason, AuditOutcome.DENIED, ProblemCodes.AUTH_FORBIDDEN));
            throw new AccessDeniedException("runAsPlatform requires PLATFORM_ADMIN");
        }
        requireReason(reason);
    }

    private <T> T platformAudited(UUID userId, UUID tenantId, String reason, Supplier<T> block) {
        logPlatformAccess(userId, reason, "started");
        auditLog.recordIndependently(platformAccess(tenantId, reason, AuditOutcome.STARTED, null));
        try {
            T result = block.get();
            logPlatformAccess(userId, reason, "ok");
            auditLog.recordIndependently(platformAccess(tenantId, reason, AuditOutcome.OK, null));
            return result;
        } catch (RuntimeException | Error e) {
            logPlatformAccess(userId, reason, "error");
            String code = e instanceof ApiProblemException problem ? problem.getCode() : ProblemCodes.SERVER_ERROR;
            auditLog.recordIndependently(platformAccess(tenantId, reason, AuditOutcome.ERROR, code));
            throw e;
        }
    }

    private <T> T inNewTransaction(Supplier<T> action) {
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return transaction.execute(status -> action.get());
    }

    private static AuditEntry platformAccess(UUID tenantId, String reason, AuditOutcome outcome, String errorCode) {
        return AuditEntry.builder(AuditLog.PLATFORM_ACCESS)
                .tenantId(tenantId)
                .outcome(outcome)
                .reason(reason == null || reason.isBlank() || reason.length() > MAX_REASON_LENGTH ? null : reason)
                .errorCode(errorCode)
                .build();
    }

    private static void requireReason(String reason) {
        if (reason == null || reason.isBlank() || reason.length() > MAX_REASON_LENGTH) {
            throw new IllegalArgumentException("runAsPlatform reason must be non-blank and at most 200 characters");
        }
    }

    private static void requireTenantId(UUID tenantId) {
        if (tenantId == null || NO_TENANT.equals(tenantId) || ROOT.equals(tenantId)) {
            throw new IllegalArgumentException("A real tenant id is required");
        }
    }

    private static boolean isPlatformAdmin() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null
                && authentication.isAuthenticated()
                && authentication.getAuthorities().stream()
                        .map(GrantedAuthority::getAuthority)
                        .anyMatch(PLATFORM_ADMIN_AUTHORITY::equals);
    }

    /**
     * Structured {@code platform_access} event ({@code outcome}: denied, started, ok, error): user id and
     * reason only, never name/email/token.
     */
    private static void logPlatformAccess(UUID userId, String reason, String outcome) {
        log.atInfo()
                .addKeyValue("event", "platform_access")
                .addKeyValue("userId", userId)
                .addKeyValue("reason", reason)
                .addKeyValue("outcome", outcome)
                .log("platform_access userId={} reason=\"{}\" outcome={}", userId, reason, outcome);
    }
}
