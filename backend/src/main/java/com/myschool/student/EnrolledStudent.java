package com.myschool.student;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * A student with an enrollment in a school year, as seen by other modules (F-104). Personal data: never logged.
 *
 * @param offeredLevelId level of the last placement
 * @param placedOn first day of the last placement
 * @param endedOn null = running
 */
public record EnrolledStudent(
        UUID studentId,
        UUID familyId,
        PersonNames names,
        String matricule,
        Instant createdAt,
        UUID establishmentId,
        UUID offeredLevelId,
        @Nullable UUID schoolClassId,
        LocalDate enrolledOn,
        LocalDate placedOn,
        @Nullable LocalDate endedOn) {

    @Override
    public String toString() {
        return "EnrolledStudent[id=" + studentId + "]";
    }
}
