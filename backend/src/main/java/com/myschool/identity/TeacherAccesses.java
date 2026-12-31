package com.myschool.identity;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Active {@code TEACHER} accesses of the <strong>current tenant</strong>, always for one school (F-111). */
public interface TeacherAccesses {

    boolean teachesIn(UUID userId, UUID establishmentId);

    /**
     * Same answer, with every access of the person locked until the end of the caller's transaction (required): it
     * cannot be stopped while a class is being given. Lock the person before classes.
     */
    boolean lockTeachesIn(UUID userId, UUID establishmentId);

    /** Those of these people who have, or had, a {@code TEACHER} access here. */
    Map<UUID, Contact> contacts(Collection<UUID> userIds);

    /**
     * Personal data: never logged.
     *
     * @param displayName the name typed at activation, null when it is empty
     */
    record Contact(@Nullable String displayName, @Nullable String email) {

        @Override
        public String toString() {
            return "Contact[redacted]";
        }
    }
}
