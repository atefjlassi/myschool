package com.myschool.shared.audit;

import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The record whose history is read by {@link AuditQuery#forTarget} (F-102 AC-33, ADR-0010 amendment).
 *
 * @param type target type, upper snake case (e.g. {@code STUDENT}, {@code FAMILY})
 * @param id target id
 * @param includeContext also match events whose context is this record (a family's history includes the
 *     events of its guardians, removed ones too)
 */
public record AuditTarget(String type, UUID id, boolean includeContext) {

    private static final Pattern TYPE = Pattern.compile("^[A-Z][A-Z_]*$");

    public AuditTarget {
        if (type == null || type.length() > 40 || !TYPE.matcher(type).matches()) {
            throw new IllegalArgumentException("Invalid audit target type");
        }
        Objects.requireNonNull(id, "id");
    }

    /** Events targeting the record only. */
    public static AuditTarget of(String type, UUID id) {
        return new AuditTarget(type, id, false);
    }

    /** Events targeting the record or one of its parts (context = this record). */
    public static AuditTarget withParts(String type, UUID id) {
        return new AuditTarget(type, id, true);
    }
}
