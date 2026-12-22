package com.myschool.student;

/**
 * Audit action codes and target types owned by the student module (F-102 design 7.1). Public so that F-109
 * (import undo) and F-005 (organization-wide audit page) use the same codes. Ids and codes only in audit
 * rows: never names, phones, birth dates or matricules (AC-31).
 */
public final class StudentAuditActions {

    public static final String TARGET_STUDENT_IMPORT = "STUDENT_IMPORT";
    public static final String TARGET_STUDENT = "STUDENT";
    public static final String TARGET_FAMILY = "FAMILY";
    public static final String TARGET_GUARDIAN = "GUARDIAN";
    public static final String TARGET_ORGANIZATION = "ORGANIZATION";

    public static final String STUDENT_CREATED = "student.created";
    public static final String STUDENT_UPDATED = "student.updated";
    public static final String STUDENT_ARCHIVED = "student.archived";
    public static final String STUDENT_RESTORED = "student.restored";
    public static final String STUDENT_DELETED = "student.deleted";
    public static final String STUDENT_MOVED_FAMILY = "student.movedFamily";
    public static final String STUDENT_ESTABLISHMENT_CHANGED = "student.establishmentChanged";
    public static final String STUDENT_VIEWED = "student.viewed";

    // F-103, target STUDENT
    public static final String ENROLLMENT_CREATED = "enrollment.created";
    public static final String ENROLLMENT_PLACEMENT_CHANGED = "enrollment.placementChanged";
    public static final String ENROLLMENT_CANCELLED = "enrollment.cancelled";
    public static final String ENROLLMENT_ENDED = "enrollment.ended";
    public static final String ENROLLMENT_REOPENED = "enrollment.reopened";

    // F-109, target STUDENT_IMPORT
    public static final String STUDENT_IMPORT_CREATED = "studentImport.created";
    public static final String STUDENT_IMPORT_UNDONE = "studentImport.undone";

    public static final String FAMILY_CREATED = "family.created";
    public static final String FAMILY_UPDATED = "family.updated";
    public static final String FAMILY_DELETED = "family.deleted";
    public static final String FAMILY_VIEWED = "family.viewed";

    public static final String GUARDIAN_CREATED = "guardian.created";
    public static final String GUARDIAN_UPDATED = "guardian.updated";
    public static final String GUARDIAN_DELETED = "guardian.deleted";

    public static final String STUDENT_NUMBERING_UPDATED = "studentNumbering.updated";

    /** {@code reason} values of {@code family.updated}. */
    public static final String REASON_ADDRESS = "address";

    public static final String REASON_PRIMARY_GUARDIAN = "primaryGuardian";

    private StudentAuditActions() {}
}
