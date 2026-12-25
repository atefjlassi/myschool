package com.myschool.student;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Who has this name or matricule in the organization (F-105, search of payments). Not limited to an establishment:
 * the caller must keep only what belongs to its own records before showing anything.
 *
 * @param familyIds families of the guardians found
 * @param students the students found
 */
public record PeopleSearchResult(Set<UUID> familyIds, List<FamilyChild> students) {

    public PeopleSearchResult {
        familyIds = Set.copyOf(familyIds);
        students = List.copyOf(students);
    }
}
