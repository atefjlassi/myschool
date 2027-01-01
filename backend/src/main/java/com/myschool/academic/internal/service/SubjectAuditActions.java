package com.myschool.academic.internal.service;

import com.myschool.shared.audit.AuditEntry;
import java.math.BigDecimal;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Audit codes of F-201 (AC-22). Target: the subject, or the level; context: the level. {@code reason} holds the old and
 * new coefficient, never a name.
 */
final class SubjectAuditActions {

    static final String CREATED = "subject.created";
    static final String RENAMED = "subject.renamed";
    static final String FILLED = "levelSubjects.filled";
    static final String SAVED = "levelSubjects.saved";
    static final String REORDERED = "levelSubjects.reordered";
    static final String ADDED = "levelSubject.added";
    static final String CHANGED = "levelSubject.changed";
    static final String REMOVED = "levelSubject.removed";

    private static final String TARGET_SUBJECT = "SUBJECT";
    private static final String TARGET_LEVEL = "OFFERED_LEVEL";

    private SubjectAuditActions() {}

    static AuditEntry subject(String action, UUID tenantId, @Nullable UUID subjectId) {
        return AuditEntry.builder(action)
                .tenantId(tenantId)
                .target(TARGET_SUBJECT, subjectId)
                .build();
    }

    static AuditEntry level(String action, UUID tenantId, @Nullable UUID offeredLevelId) {
        return AuditEntry.builder(action)
                .tenantId(tenantId)
                .target(TARGET_LEVEL, offeredLevelId)
                .build();
    }

    static AuditEntry inLevel(String action, UUID tenantId, UUID offeredLevelId, UUID subjectId, String reason) {
        return AuditEntry.builder(action)
                .tenantId(tenantId)
                .target(TARGET_SUBJECT, subjectId)
                .context(TARGET_LEVEL, offeredLevelId)
                .reason(reason)
                .build();
    }

    /** {@code 1.5}, {@code to complete} or {@code not counted}. */
    static String weight(boolean counted, @Nullable BigDecimal coefficient) {
        if (!counted) {
            return "not counted";
        }
        return coefficient == null ? "to complete" : Coefficients.text(coefficient);
    }
}
