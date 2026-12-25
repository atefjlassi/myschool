package com.myschool.student;

import java.util.UUID;

/** A guardian who can pay (F-105 AC-6): names only, never a phone (AC-2). Personal data: never logged. */
public record FamilyGuardian(
        UUID id, UUID familyId, PersonNames names, GuardianRelationship relationship, boolean primary) {

    @Override
    public String toString() {
        return "FamilyGuardian[id=" + id + "]";
    }
}
