package com.myschool.student;

import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** A student as seen by other modules (F-103, F-105, F-206). Personal data: never logged. */
public record StudentRef(
        UUID id,
        UUID familyId,
        UUID establishmentId,
        String matricule,
        PersonNames names,
        @Nullable LocalDate birthDate,
        @Nullable Gender gender,
        StudentStatus status) {

    @Override
    public String toString() {
        return "StudentRef[id=" + id + "]";
    }
}
