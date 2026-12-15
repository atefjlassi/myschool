package com.myschool.shared.audit;

/** Outcome of an audited action (AC-17); {@code started} only for {@code platform.access} (AC-20). */
public enum AuditOutcome {
    OK("ok"),
    DENIED("denied"),
    ERROR("error"),
    STARTED("started");

    private final String code;

    AuditOutcome(String code) {
        this.code = code;
    }

    /** Value stored in {@code audit_event.outcome} and returned by the API. */
    public String code() {
        return code;
    }

    public static AuditOutcome fromCode(String code) {
        for (AuditOutcome outcome : values()) {
            if (outcome.code.equals(code)) {
                return outcome;
            }
        }
        throw new IllegalArgumentException("Unknown audit outcome");
    }
}
