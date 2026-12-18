package com.myschool.shared.security;

import java.util.Set;
import java.util.UUID;

/** Establishments a caller may access with some roles: all of the organization, or only some. */
public sealed interface EstablishmentScope {

    boolean includes(UUID establishmentId);

    /** Organization-wide access (a grant with no establishment). */
    record All() implements EstablishmentScope {
        @Override
        public boolean includes(UUID establishmentId) {
            return true;
        }
    }

    /** Access limited to {@code establishmentIds} (possibly empty: no access at all). */
    record Only(Set<UUID> establishmentIds) implements EstablishmentScope {

        public Only {
            establishmentIds = Set.copyOf(establishmentIds);
        }

        @Override
        public boolean includes(UUID establishmentId) {
            return establishmentIds.contains(establishmentId);
        }
    }

    EstablishmentScope ALL = new All();

    EstablishmentScope NONE = new Only(Set.of());
}
