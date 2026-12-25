package com.myschool.student;

import java.util.List;
import java.util.UUID;

/** One page of families found by name or matricule (F-105 AC-2), sorted by name. Ids only. */
public record FamilySearchPage(List<UUID> familyIds, long total) {

    public FamilySearchPage {
        familyIds = List.copyOf(familyIds);
    }
}
