package com.myschool.student;

import java.time.Instant;
import java.util.UUID;

/** A student of a family, as seen by other modules (F-104 sibling ranks). Ids and the order of the files only. */
public record FamilyMember(UUID studentId, UUID familyId, Instant createdAt, String matricule) {

    @Override
    public String toString() {
        return "FamilyMember[id=" + studentId + "]";
    }
}
