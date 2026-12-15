package com.myschool.shared.audit;

/**
 * Who acted: a resolved user ({@code app_user.id}), an anonymous caller of a public endpoint, or the
 * system (no request user, e.g. a background job).
 */
public enum AuditActorType {
    USER,
    SYSTEM,
    ANONYMOUS
}
