package com.myschool.teaching.internal.service;

import com.myschool.shared.audit.AuditEntry;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Audit codes of F-111 (AC-19). Target: the class; context: the teacher. Ids only. */
final class TeachingAuditActions {

    static final String ADDED = "teacherClass.added";
    static final String REMOVED = "teacherClass.removed";
    static final String VIEWED = "teacherClass.viewed";

    private static final String TARGET_SCHOOL_CLASS = "SCHOOL_CLASS";
    private static final String CONTEXT_USER = "APP_USER";

    private TeachingAuditActions() {}

    static AuditEntry entry(String action, UUID tenantId, @Nullable UUID schoolClassId, UUID teacherId) {
        return AuditEntry.builder(action)
                .tenantId(tenantId)
                .target(TARGET_SCHOOL_CLASS, schoolClassId)
                .context(CONTEXT_USER, teacherId)
                .build();
    }
}
