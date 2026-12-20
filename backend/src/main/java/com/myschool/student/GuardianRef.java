package com.myschool.student;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** A guardian as seen by other modules (F-105 receipt payer). Personal data: never logged. */
public record GuardianRef(
        UUID id,
        PersonNames names,
        GuardianRelationship relationship,
        @Nullable String phone,
        boolean primary) {

    @Override
    public String toString() {
        return "GuardianRef[id=" + id + "]";
    }
}
