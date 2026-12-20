package com.myschool.student;

import java.util.List;
import java.util.UUID;

/** A family as seen by other modules (F-104 sibling discount, F-105 payer): ids and its primary guardian. */
public record FamilyRef(UUID id, List<UUID> studentIds, GuardianRef primaryGuardian) {

    public FamilyRef {
        studentIds = List.copyOf(studentIds);
    }
}
