package com.myschool.shared.tenant;

import com.myschool.shared.tenant.internal.TenantContextHolder;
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
 * Current user/tenant of the thread (ADR-0002, F-002 design section 4). The tenant comes only from
 * the JWT {@code tenant_id} claim, bound per request by identity's {@code TenantResolutionFilter}.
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
     * tenant, then restores the previous scope. Writes to tenant-owned entities are not supported.
     *
     * @param reason why the cross-tenant access is needed (no personal data, max 200 chars); logged
     */
    public <T> T runAsPlatform(String reason, Supplier<T> action) {
        TenantScope previous = TenantContextHolder.get();
        UUID userId = previous == null ? null : previous.userId();
        if (!isPlatformAdmin()) {
            logPlatformAccess(userId, reason, "denied");
            throw new AccessDeniedException("runAsPlatform requires PLATFORM_ADMIN");
        }
        if (reason == null || reason.isBlank() || reason.length() > MAX_REASON_LENGTH) {
            throw new IllegalArgumentException("runAsPlatform reason must be non-blank and at most 200 characters");
        }
        logPlatformAccess(userId, reason, "started");
        TenantContextHolder.bind(new TenantScope(userId, null, true));
        try {
            TransactionTemplate platformTransaction = new TransactionTemplate(transactionManager);
            platformTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            T result = platformTransaction.execute(status -> action.get());
            logPlatformAccess(userId, reason, "ok");
            return result;
        } catch (RuntimeException | Error e) {
            logPlatformAccess(userId, reason, "error");
            throw e;
        } finally {
            TenantContextHolder.restore(previous);
        }
    }

    public void runAsPlatform(String reason, Runnable action) {
        runAsPlatform(reason, () -> {
            action.run();
            return null;
        });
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
