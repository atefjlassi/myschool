package com.myschool.teaching.internal.service;

import com.myschool.shared.audit.AuditEntry;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Audit codes of F-111 (AC-19): target the class, context the teacher; and of F-201 (AC-22): target the subject of the
 * level, context the teacher, reason the class. Ids only.
 */
final class TeachingAuditActions {

    static final String ADDED = "teacherClass.added";
    static final String REMOVED = "teacherClass.removed";
    static final String VIEWED = "teacherClass.viewed";
    static final String SUBJECTS_SET = "teacherSubjects.set";
    static final String SUBJECT_ADDED = "teacherSubject.added";
    static final String SUBJECT_REMOVED = "teacherSubject.removed";

    private static final String TARGET_SCHOOL_CLASS = "SCHOOL_CLASS";
    private static final String TARGET_LEVEL_SUBJECT = "LEVEL_SUBJECT";
    private static final String CONTEXT_USER = "APP_USER";

    private TeachingAuditActions() {}

    static AuditEntry entry(String action, UUID tenantId, @Nullable UUID schoolClassId, UUID teacherId) {
        return AuditEntry.builder(action)
                .tenantId(tenantId)
                .target(TARGET_SCHOOL_CLASS, schoolClassId)
                .context(CONTEXT_USER, teacherId)
                .build();
    }

    static AuditEntry subject(String action, UUID tenantId, UUID levelSubjectId, UUID schoolClassId, UUID teacherId) {
        return AuditEntry.builder(action)
                .tenantId(tenantId)
                .target(TARGET_LEVEL_SUBJECT, levelSubjectId)
                .context(CONTEXT_USER, teacherId)
                .reason("class " + schoolClassId)
                .build();
    }
}
