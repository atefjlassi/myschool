package com.myschool.shared.audit;

import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** One stored {@code audit_event} row (read side). */
public record AuditRecord(
        UUID id,
        Instant occurredAt,
        AuditActorType actorType,
        @Nullable UUID actorUserId,
        boolean platformScope,
        @Nullable UUID tenantId,
        String action,
        @Nullable String targetType,
        @Nullable UUID targetId,
        @Nullable String contextType,
        @Nullable UUID contextId,
        AuditOutcome outcome,
        @Nullable String reason,
        @Nullable String errorCode,
        @Nullable String requestId) {}
