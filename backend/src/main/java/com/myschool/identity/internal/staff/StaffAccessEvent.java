package com.myschool.identity.internal.staff;

import com.myschool.shared.security.Role;
import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** One line of the Historique of a person (ADR-0028 §2): ids and codes only. A null place means all the schools. */
public record StaffAccessEvent(
        Instant occurredAt,
        UUID actorUserId,
        Action action,
        Role role,
        @Nullable UUID establishmentId,
        @Nullable Role previousRole,
        @Nullable UUID previousEstablishmentId,
        @Nullable UUID userId,
        @Nullable UUID invitationId) {

    public enum Action {
        INVITED,
        INVITATION_RESENT,
        INVITATION_CANCELLED,
        INVITATION_ACCEPTED,
        ACCESS_ADDED,
        ACCESS_CHANGED,
        ACCESS_STOPPED
    }
}
