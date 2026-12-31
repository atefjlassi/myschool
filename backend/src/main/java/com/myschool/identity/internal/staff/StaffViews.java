package com.myschool.identity.internal.staff;

import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.InvitationStatus;
import com.myschool.api.model.Locale;
import com.myschool.api.model.MembershipRole;
import com.myschool.api.model.StaffAccess;
import com.myschool.api.model.StaffInvitation;
import com.myschool.api.model.StaffPastAccess;
import com.myschool.api.model.StaffRole;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Accesses and invitations as the API shows them to one caller. */
@Component
@RequiredArgsConstructor
public class StaffViews {

    private final EstablishmentApi establishmentApi;

    /** Every school of the organization by id, oldest first. */
    public Map<UUID, EstablishmentRef> places() {
        Map<UUID, EstablishmentRef> places = new LinkedHashMap<>();
        establishmentApi
                .findAll()
                .forEach(school -> places.put(
                        school.id(), new EstablishmentRef(school.id(), school.nameFr()).nameAr(school.nameAr())));
        return places;
    }

    public static StaffInvitation invitation(
            Invitation invitation, Map<UUID, EstablishmentRef> places, Set<AccessGrant> caller, Instant now) {
        return new StaffInvitation()
                .id(invitation.getId())
                .email(invitation.getEmail())
                .role(StaffRole.fromValue(invitation.getRole().name()))
                .establishment(place(places, invitation.getEstablishmentId()))
                .language(Locale.fromValue(invitation.getLanguage()))
                .status(
                        invitation.isExpired(now)
                                ? InvitationStatus.EXPIRED
                                : InvitationStatus.fromValue(
                                        invitation.getStatus().name()))
                .expiresAt(utc(invitation.getExpiresAt()))
                .sentAt(utc(invitation.getLastSentAt()))
                .manageable(StaffAccessRules.mayGive(caller, invitation.getRole(), invitation.getEstablishmentId()));
    }

    static StaffAccess access(StaffQueries.Row row, Map<UUID, EstablishmentRef> places, boolean manageable) {
        return new StaffAccess()
                .id(row.id())
                .role(MembershipRole.fromValue(row.grant().role().name()))
                .establishment(place(places, row.grant().establishmentId()))
                // the row only changes when the access is given or stopped, so this is when it was given
                .since(utc(row.updatedAt()))
                .manageable(manageable)
                .version(row.version());
    }

    static StaffPastAccess past(Role role, @Nullable UUID establishmentId, Map<UUID, EstablishmentRef> places) {
        return new StaffPastAccess()
                .role(MembershipRole.fromValue(role.name()))
                .establishment(place(places, establishmentId));
    }

    static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    private static @Nullable EstablishmentRef place(
            Map<UUID, EstablishmentRef> places, @Nullable UUID establishmentId) {
        return establishmentId == null ? null : places.get(establishmentId);
    }
}
