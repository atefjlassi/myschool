package com.myschool.identity.internal.staff;

import com.myschool.identity.StaffAccessEnded;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.Membership;
import com.myschool.identity.internal.domain.MembershipRepository;
import com.myschool.identity.internal.domain.MembershipStatus;
import com.myschool.identity.internal.invitation.InvitationAuditActions;
import com.myschool.identity.internal.staff.StaffAccessEvent.Action;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Gives and stops accesses (ADR-0028 §1): the role and the place of a membership never change. An access is given by
 * waking up the stopped row with the same role and place, or by a new row.
 */
@Component
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class StaffGrants {

    static final String ACCESS_STOPPED = "staff.accessStopped";
    static final String TARGET_MEMBERSHIP = "MEMBERSHIP";
    static final String CONTEXT_USER = "APP_USER";

    /** Audit reason, no personal data. */
    static final String REPLACED = "replaced by all schools";

    private final StaffQueries queries;
    private final MembershipRepository membershipRepository;
    private final InvitationRepository invitationRepository;
    private final StaffAccessEvents events;
    private final AuditLog auditLog;
    private final TenantContext tenantContext;
    private final ApplicationEventPublisher publisher;

    /** Locks the person, then reads all their memberships here, stopped ones included. */
    public List<Membership> lock(UUID userId) {
        queries.lockPerson(userId);
        return membershipRepository.findByUserId(userId);
    }

    /**
     * Gives the access, unless the person has it already. All schools ({@code establishmentId} null) also stops the
     * accesses of the same role for single schools (AC-21).
     *
     * @param rows every membership of the person, from {@link #lock}
     * @return the access given, or null when the person had it
     */
    public @Nullable Membership give(List<Membership> rows, UUID userId, Role role, @Nullable UUID establishmentId) {
        if (covered(rows, role, establishmentId)) {
            return null;
        }
        if (establishmentId == null) {
            rows.stream().filter(row -> isActive(row) && row.getRole() == role).forEach(row -> {
                stop(row);
                auditLog.record(stopped(row, REPLACED));
            });
        }
        Membership access = rows.stream()
                .filter(row -> row.getRole() == role && Objects.equals(row.getEstablishmentId(), establishmentId))
                .findFirst()
                .orElseGet(() -> Membership.builder()
                        .userId(userId)
                        .role(role)
                        .establishmentId(establishmentId)
                        .build());
        access.setStatus(MembershipStatus.ACTIVE);
        return membershipRepository.saveAndFlush(access);
    }

    /** The only place where an access ends: what depends on it ends in the same transaction (ADR-0029 §6). */
    void stop(Membership access) {
        access.setStatus(MembershipStatus.REVOKED);
        membershipRepository.saveAndFlush(access);
        publisher.publishEvent(new StaffAccessEnded(access.getUserId(), access.getRole(), access.getEstablishmentId()));
    }

    AuditEntry stopped(Membership access, @Nullable String reason) {
        return AuditEntry.builder(ACCESS_STOPPED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_MEMBERSHIP, access.getId())
                .context(CONTEXT_USER, access.getUserId())
                .reason(reason)
                .build();
    }

    /** AC-25: cancels the pending invitations {@code sender} may no longer send with the grants they have left. */
    void cancelUnsendable(UUID sender, Set<AccessGrant> left, UUID actor, Instant now) {
        for (Invitation invitation : invitationRepository.findPendingBySenderForUpdate(sender)) {
            if (!unsendable(invitation, left)) {
                continue;
            }
            invitation.setStatus(InvitationStatus.REVOKED);
            invitation.setRevokedAt(now);
            invitation.setRevokedBy(actor);
            invitationRepository.saveAndFlush(invitation);
            auditLog.record(AuditEntry.builder(InvitationAuditActions.REVOKED)
                    .tenantId(invitation.getTenantId())
                    .target(InvitationAuditActions.TARGET_INVITATION, invitation.getId())
                    .build());
            events.record(Action.INVITATION_CANCELLED, invitation, actor, null, now);
        }
    }

    /** Owner invitations belong to the platform: never touched here. */
    static boolean unsendable(Invitation invitation, Set<AccessGrant> grants) {
        return StaffAccessRules.isManaged(invitation.getRole())
                && !StaffAccessRules.mayGive(grants, invitation.getRole(), invitation.getEstablishmentId());
    }

    /** Does one of the active {@code rows} already give this role in this place, or in all the schools? */
    static boolean covered(List<Membership> rows, Role role, @Nullable UUID establishmentId) {
        return rows.stream()
                .filter(StaffGrants::isActive)
                .anyMatch(row -> row.getRole() == role
                        && (row.getEstablishmentId() == null
                                || Objects.equals(row.getEstablishmentId(), establishmentId)));
    }

    static boolean isActive(Membership row) {
        return row.getStatus() == MembershipStatus.ACTIVE;
    }

    static AccessGrant grant(Membership row) {
        return new AccessGrant(row.getRole(), row.getEstablishmentId());
    }

    static Set<AccessGrant> activeGrants(List<Membership> rows) {
        return rows.stream()
                .filter(StaffGrants::isActive)
                .map(StaffGrants::grant)
                .collect(Collectors.toUnmodifiableSet());
    }
}
