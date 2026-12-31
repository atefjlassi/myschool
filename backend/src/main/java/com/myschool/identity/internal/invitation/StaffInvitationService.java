package com.myschool.identity.internal.invitation;

import com.myschool.api.model.EmailDeliveryStatus;
import com.myschool.api.model.StaffInvitation;
import com.myschool.api.model.StaffInvitationIssued;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.invitation.InvitationIssuer.Issued;
import com.myschool.identity.internal.staff.StaffAccessEvent.Action;
import com.myschool.identity.internal.staff.StaffAccessEvents;
import com.myschool.identity.internal.staff.StaffAccessRules;
import com.myschool.identity.internal.staff.StaffQueries;
import com.myschool.identity.internal.staff.StaffViews;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.shared.web.RateLimitedException;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Invitations sent by a school to its staff (F-107 AC-7 to AC-15, F-111 AC-1 to AC-5). The e-mail leaves after the commit.
 *
 * <p>Keycloak is never asked and nothing says that the e-mail belongs to another organization: an owner could
 * otherwise test who works in another school (ADR-0013 §3.4).
 */
@Service
@RequiredArgsConstructor
public class StaffInvitationService {

    /** F-111 AC-5: a school invites all its teachers in one morning. */
    static final int EMAILS_PER_HOUR = 100;

    private static final Duration WINDOW = Duration.ofHours(1);

    private final InvitationIssuer issuer;
    private final InvitationRepository invitationRepository;
    private final StaffQueries staffQueries;
    private final StaffAccessEvents events;
    private final StaffViews views;
    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess access;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;
    private final Clock clock;

    public StaffInvitationIssued invite(String email, Role role, @Nullable UUID establishmentId, String language) {
        AuditEntry template = audit(InvitationAuditActions.SENT, null);
        return deliver(auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    requireMayGive(role, establishmentId);
                    if (establishmentId != null && !establishmentApi.exists(establishmentId)) {
                        throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
                    }
                    String normalized = InvitationIssuer.normalize(email);
                    // AC-24: nobody gives themself an access, not even by e-mail
                    if (staffQueries.isEmailOf(caller(), normalized)) {
                        throw ApiProblemException.conflict(ProblemCodes.STAFF_OWN_ACCESS);
                    }
                    requireNotMember(normalized, role, establishmentId);
                    issuer.requireNonePending(normalized, role);
                    requireWithinLimit();
                    Issued issued = issuer.issue(normalized, role, establishmentId, language);
                    written(template, Action.INVITED, issued.invitation());
                    return issued;
                })));
    }

    /** AC-14: new link and 7 new days. */
    public StaffInvitationIssued resend(UUID invitationId) {
        AuditEntry template = audit(InvitationAuditActions.RESENT, invitationId);
        return deliver(auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    Invitation invitation = lockManageable(invitationId);
                    InvitationIssuer.requirePending(invitation);
                    requireNotMember(invitation.getEmail(), invitation.getRole(), invitation.getEstablishmentId());
                    requireWithinLimit();
                    Issued issued = issuer.reissue(invitation);
                    written(template, Action.INVITATION_RESENT, issued.invitation());
                    return issued;
                })));
    }

    /** AC-14: cancel. */
    public StaffInvitation revoke(UUID invitationId) {
        AuditEntry template = audit(InvitationAuditActions.REVOKED, invitationId);
        return auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    Invitation revoked = issuer.revoke(lockManageable(invitationId));
                    written(template, Action.INVITATION_CANCELLED, revoked);
                    return view(revoked);
                }));
    }

    private void written(AuditEntry template, Action action, Invitation invitation) {
        auditLog.record(template.withTargetId(invitation.getId()));
        events.record(action, invitation, caller(), null, Instant.now(clock));
    }

    private StaffInvitationIssued deliver(Issued issued) {
        InvitationIssue issue = issuer.deliver(issued);
        return new StaffInvitationIssued(
                transactions.readOnly(() -> view(issue.invitation())),
                URI.create(issue.invitationUrl()),
                issue.emailSent() ? EmailDeliveryStatus.SENT : EmailDeliveryStatus.FAILED);
    }

    private StaffInvitation view(Invitation invitation) {
        return StaffViews.invitation(invitation, views.places(), access.currentGrants(), Instant.now(clock));
    }

    /** Unknown, of another organization, an owner's, or out of sight: {@code 404}. Visible but not mine: {@code 403}. */
    private Invitation lockManageable(UUID invitationId) {
        Invitation invitation = invitationRepository
                .findByIdForUpdate(invitationId)
                .filter(found -> StaffAccessRules.isManaged(found.getRole())
                        && StaffAccessRules.maySee(access.currentGrants(), found.getRole(), found.getEstablishmentId()))
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.INVITATION_NOT_FOUND));
        requireMayGive(invitation.getRole(), invitation.getEstablishmentId());
        return invitation;
    }

    private void requireMayGive(Role role, @Nullable UUID establishmentId) {
        if (!StaffAccessRules.mayGive(access.currentGrants(), role, establishmentId)) {
            throw new ApiProblemException(
                    HttpStatus.FORBIDDEN, ProblemCodes.STAFF_ACCESS_NOT_ALLOWED, "Access the caller may not give");
        }
    }

    private void requireNotMember(String email, Role role, @Nullable UUID establishmentId) {
        if (staffQueries.emailHasAccess(email, role, establishmentId)) {
            throw ApiProblemException.conflict(ProblemCodes.INVITATION_ALREADY_MEMBER);
        }
    }

    /** AC-15. Two requests at the same moment can pass the limit by one: accepted (design). */
    private void requireWithinLimit() {
        Instant now = Instant.now(clock);
        List<Instant> sent = events.emailsSince(now.minus(WINDOW));
        if (sent.size() >= EMAILS_PER_HOUR) {
            Instant free = sent.get(sent.size() - EMAILS_PER_HOUR).plus(WINDOW);
            throw new RateLimitedException(
                    Duration.between(now, free).toSeconds() + 1, "Too many staff invitation e-mails this hour");
        }
    }

    private AuditEntry audit(String action, @Nullable UUID invitationId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(InvitationAuditActions.TARGET_INVITATION, invitationId)
                .build();
    }

    private UUID caller() {
        return tenantContext.currentUserId().orElseThrow();
    }
}
