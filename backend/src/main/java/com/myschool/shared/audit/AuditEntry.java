package com.myschool.shared.audit;

import java.util.UUID;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * What to audit (AC-17), without the fields the writer fills itself (id, time, actor, platform scope,
 * request id). Ids and codes only: no personal data can be expressed (no free-form payload).
 *
 * @param action dotted code such as {@code organization.created}
 * @param tenantId organization concerned (for {@code organization.*} the organization itself)
 * @param targetType upper snake case, e.g. {@code ORGANIZATION}
 * @param contextType aggregate the target belongs to (F-102, ADR-0010 amendment), e.g. {@code FAMILY} for
 *     a guardian; set together with {@code contextId}
 * @param reason developer-written constant (no personal data by review rule), max 200 chars
 * @param errorCode ProblemDetail {@code code} for {@code denied}/{@code error}; never an exception message
 */
public record AuditEntry(
        String action,
        @Nullable UUID tenantId,
        @Nullable String targetType,
        @Nullable UUID targetId,
        @Nullable String contextType,
        @Nullable UUID contextId,
        AuditOutcome outcome,
        @Nullable String reason,
        @Nullable String errorCode) {

    static final Pattern ACTION = Pattern.compile("^[a-z][a-zA-Z]*(\\.[a-z][a-zA-Z]*)+$");
    static final Pattern TARGET_TYPE = Pattern.compile("^[A-Z][A-Z_]*$");
    static final Pattern ERROR_CODE = Pattern.compile("^[a-z][a-zA-Z]*(\\.[a-z][a-zA-Z]*)+$");
    static final int MAX_ACTION = 64;
    static final int MAX_TARGET_TYPE = 40;
    static final int MAX_REASON = 200;
    static final int MAX_ERROR_CODE = 64;

    public AuditEntry {
        if (action == null
                || action.length() > MAX_ACTION
                || !ACTION.matcher(action).matches()) {
            throw new IllegalArgumentException("Invalid audit action");
        }
        if (targetType != null
                && (targetType.length() > MAX_TARGET_TYPE
                        || !TARGET_TYPE.matcher(targetType).matches())) {
            throw new IllegalArgumentException("Invalid audit target type");
        }
        if ((contextType == null) != (contextId == null)
                || (contextType != null
                        && (contextType.length() > MAX_TARGET_TYPE
                                || !TARGET_TYPE.matcher(contextType).matches()))) {
            throw new IllegalArgumentException("Invalid audit context");
        }
        if (outcome == null) {
            throw new IllegalArgumentException("Audit outcome is required");
        }
        if (reason != null && (reason.isBlank() || reason.length() > MAX_REASON)) {
            throw new IllegalArgumentException("Invalid audit reason");
        }
        if (errorCode != null
                && (errorCode.length() > MAX_ERROR_CODE
                        || !ERROR_CODE.matcher(errorCode).matches())) {
            throw new IllegalArgumentException("Invalid audit error code");
        }
    }

    public static Builder builder(String action) {
        return new Builder(action);
    }

    /** Same entry with another outcome and error code (failure events of {@link AuditLog#guard}). */
    public AuditEntry withOutcome(AuditOutcome newOutcome, @Nullable String newErrorCode) {
        return new AuditEntry(
                action, tenantId, targetType, targetId, contextType, contextId, newOutcome, reason, newErrorCode);
    }

    /** Same entry with another target id (known only after the action, e.g. a created row). */
    public AuditEntry withTargetId(@Nullable UUID newTargetId) {
        return new AuditEntry(
                action, tenantId, targetType, newTargetId, contextType, contextId, outcome, reason, errorCode);
    }

    /** Same entry with another developer-written reason constant (no personal data). */
    public AuditEntry withReason(@Nullable String newReason) {
        return new AuditEntry(
                action, tenantId, targetType, targetId, contextType, contextId, outcome, newReason, errorCode);
    }

    /** Same entry with the aggregate the target belongs to (F-102: {@code FAMILY} of a guardian). */
    public AuditEntry withContext(String newContextType, UUID newContextId) {
        return new AuditEntry(
                action, tenantId, targetType, targetId, newContextType, newContextId, outcome, reason, errorCode);
    }

    public static final class Builder {

        private final String action;
        private UUID tenantId;
        private String targetType;
        private UUID targetId;
        private String contextType;
        private UUID contextId;
        private AuditOutcome outcome = AuditOutcome.OK;
        private String reason;
        private String errorCode;

        private Builder(String action) {
            this.action = action;
        }

        public Builder tenantId(@Nullable UUID value) {
            this.tenantId = value;
            return this;
        }

        public Builder target(String type, @Nullable UUID id) {
            this.targetType = type;
            this.targetId = id;
            return this;
        }

        /** The aggregate the target belongs to (F-102, ADR-0010 amendment); ids only. */
        public Builder context(String type, UUID id) {
            this.contextType = type;
            this.contextId = id;
            return this;
        }

        public Builder outcome(AuditOutcome value) {
            this.outcome = value;
            return this;
        }

        public Builder reason(@Nullable String value) {
            this.reason = value;
            return this;
        }

        public Builder errorCode(@Nullable String value) {
            this.errorCode = value;
            return this;
        }

        public AuditEntry build() {
            return new AuditEntry(
                    action, tenantId, targetType, targetId, contextType, contextId, outcome, reason, errorCode);
        }
    }
}
