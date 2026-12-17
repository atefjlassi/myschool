package com.myschool.shared.audit;

import com.myschool.shared.logging.LogSafe;
import com.myschool.shared.tenant.TenantScope;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.slf4j.MDC;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Append-only audit writer (F-004 AC-17..AC-20, ADR-0010). Fills id (UUIDv7), time, actor, platform
 * scope and request id itself; the caller only says what happened ({@link AuditEntry}).
 *
 * <p>Reads the thread scope through {@link TenantContextHolder} (not {@code TenantContext}, which
 * itself writes {@code platform.access} events through this class).
 */
@Slf4j
@Component
public class AuditLog {

    public static final String PLATFORM_ACCESS = "platform.access";
    public static final String REQUEST_ID_MDC_KEY = "requestId";

    private static final SecureRandom RANDOM = new SecureRandom();

    private static final String INSERT = """
            INSERT INTO audit_event (id, occurred_at, actor_type, actor_user_id, platform_scope, tenant_id,
                                     action, target_type, target_id, outcome, reason, error_code, request_id)
            VALUES (:id, :occurredAt, :actorType, :actorUserId, :platformScope, :tenantId,
                    :action, :targetType, :targetId, :outcome, :reason, :errorCode, :requestId)
            """;

    private final JdbcClient jdbcClient;
    private final TransactionTemplate independentTransaction;
    private final Clock clock;

    public AuditLog(JdbcClient jdbcClient, PlatformTransactionManager transactionManager, Clock clock) {
        this.jdbcClient = jdbcClient;
        this.clock = clock;
        this.independentTransaction = new TransactionTemplate(transactionManager);
        this.independentTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /**
     * Writes {@code entry} in the caller's transaction (AC-19 "same transaction"): committed or rolled
     * back with the business change. A missing transaction is a bug, not a silent loss.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(AuditEntry entry) {
        insert(entry);
    }

    /**
     * Writes {@code entry} in its own transaction ({@code REQUIRES_NEW}): survives the caller's
     * rollback. Used for {@code denied}/{@code error} events and every {@code platform.access} event.
     * If the insert itself fails, logs {@code audit_write_failed} and returns: the original failure of
     * the caller is never masked.
     */
    public void recordIndependently(AuditEntry entry) {
        try {
            independentTransaction.executeWithoutResult(status -> insert(entry));
        } catch (RuntimeException e) {
            log.atError()
                    .addKeyValue("event", "audit_write_failed")
                    .addKeyValue("action", entry.action())
                    .addKeyValue("outcome", entry.outcome().code())
                    .addKeyValue("requestId", MDC.get(REQUEST_ID_MDC_KEY))
                    .setCause(LogSafe.sanitize(e))
                    .log(
                            "audit_write_failed action={} outcome={} requestId={}",
                            entry.action(),
                            entry.outcome().code(),
                            MDC.get(REQUEST_ID_MDC_KEY));
        }
    }

    /**
     * Runs {@code action} (which opens its own transaction and calls {@link #record} for the success
     * event). On failure, after the rollback, writes {@code template} with outcome {@code denied} or
     * {@code error} and the problem code ({@link #recordIndependently}), then rethrows. Call it from
     * outside any transaction.
     */
    public <T> T guard(AuditEntry template, Supplier<T> action) {
        try {
            return action.get();
        } catch (RuntimeException e) {
            recordIndependently(failure(template, e));
            throw e;
        }
    }

    static AuditEntry failure(AuditEntry template, RuntimeException e) {
        if (e instanceof AccessDeniedException) {
            return template.withOutcome(AuditOutcome.DENIED, ProblemCodes.AUTH_FORBIDDEN);
        }
        if (e instanceof ApiProblemException problem) {
            boolean denied = problem.getStatus() == HttpStatus.FORBIDDEN
                    || ProblemCodes.DENIED_CODES.contains(problem.getCode());
            AuditOutcome outcome = denied ? AuditOutcome.DENIED : AuditOutcome.ERROR;
            return template.withOutcome(outcome, problem.getCode());
        }
        if (e instanceof OptimisticLockingFailureException) {
            return template.withOutcome(AuditOutcome.ERROR, ProblemCodes.RESOURCE_CONFLICT);
        }
        return template.withOutcome(AuditOutcome.ERROR, ProblemCodes.SERVER_ERROR);
    }

    private void insert(AuditEntry entry) {
        TenantScope scope = TenantContextHolder.get();
        UUID userId = scope == null ? null : scope.userId();
        boolean platformScope = PLATFORM_ACCESS.equals(entry.action()) || (scope != null && scope.platformEntry());
        jdbcClient
                .sql(INSERT)
                .param("id", uuidV7())
                .param("occurredAt", Timestamp.from(Instant.now(clock)))
                .param("actorType", actorType(userId).name())
                .param("actorUserId", userId)
                .param("platformScope", platformScope)
                .param("tenantId", entry.tenantId())
                .param("action", entry.action())
                .param("targetType", entry.targetType())
                .param("targetId", entry.targetId())
                .param("outcome", entry.outcome().code())
                .param("reason", entry.reason())
                .param("errorCode", entry.errorCode())
                .param("requestId", MDC.get(REQUEST_ID_MDC_KEY))
                .update();
    }

    private static AuditActorType actorType(@Nullable UUID userId) {
        if (userId != null) {
            return AuditActorType.USER;
        }
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication instanceof AnonymousAuthenticationToken
                ? AuditActorType.ANONYMOUS
                : AuditActorType.SYSTEM;
    }

    /** RFC 9562 UUIDv7: 48-bit Unix milliseconds, version 7, variant 2, random rest. */
    UUID uuidV7() {
        long millis = Instant.now(clock).toEpochMilli();
        long msb = (millis << 16) | 0x7000L | (RANDOM.nextInt() & 0x0FFFL);
        long lsb = (RANDOM.nextLong() & 0x3FFFFFFFFFFFFFFFL) | 0x8000000000000000L;
        return new UUID(msb, lsb);
    }
}
