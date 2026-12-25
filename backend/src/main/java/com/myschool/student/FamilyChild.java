package com.myschool.student;

import java.util.UUID;

/**
 * A child of a family with names and matricule only (F-105 AC-2): no phone, no birth date, nothing of the file.
 * Personal data: never logged.
 *
 * @param establishmentId where the student's file is today
 */
public record FamilyChild(UUID id, UUID familyId, UUID establishmentId, String matricule, PersonNames names) {

    @Override
    public String toString() {
        return "FamilyChild[id=" + id + "]";
    }
}
