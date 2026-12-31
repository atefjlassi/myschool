package com.myschool.identity.internal.invitation;

import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;

/**
 * Link, e-mail and life of an invitation, shared by the platform console (owners, F-004) and the schools (staff,
 * F-107). Who may do it is the caller's business. Everything but {@link #deliver} runs in the caller's transaction, in
 * the organization of the invitation.
 */
@Component
@RequiredArgsConstructor
class InvitationIssuer {

    private final InvitationRepository invitationRepository;
    private final TenantContext tenantContext;
    private final InvitationMailer mailer;
    private final InvitationLinks links;
    private final InvitationProperties properties;
    private final Clock clock;

    /** The raw {@code token} is a secret: not in {@link #toString()}. */
    record Issued(Invitation invitation, String token) {

        @Override
        public String toString() {
            return "Issued[invitationId=" + invitation.getId() + "]";
        }
    }

    static String normalize(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }

    /** @param email from {@link #normalize} */
    void requireNonePending(String email, Role role) {
        if (invitationRepository.existsByEmailAndRoleAndStatus(email, role, InvitationStatus.PENDING)) {
            throw ApiProblemException.conflict(ProblemCodes.INVITATION_ALREADY_PENDING);
        }
    }

    /** New invitation, valid 7 days, sent by the current user. */
    Issued issue(String email, Role role, @Nullable UUID establishmentId, String language) {
        Invitation invitation = Invitation.builder()
                .email(email)
                .role(role)
                .establishmentId(establishmentId)
                .language(language)
                .status(InvitationStatus.PENDING)
                .sentCount(0)
                .build();
        try {
            return send(invitation);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e)) {
                throw ApiProblemException.conflict(ProblemCodes.INVITATION_ALREADY_PENDING);
            }
            throw e;
        }
    }

    /** New link (the old one stops working) and 7 new days; the current user becomes the sender. */
    Issued reissue(Invitation invitation) {
        requirePending(invitation);
        invitation.setAccountEmailSentAt(null);
        return send(invitation);
    }

    Invitation revoke(Invitation invitation) {
        requirePending(invitation);
        invitation.setStatus(InvitationStatus.REVOKED);
        invitation.setRevokedAt(Instant.now(clock));
        invitation.setRevokedBy(tenantContext.currentUserId().orElse(null));
        return invitationRepository.saveAndFlush(invitation);
    }

    /** After the commit: an e-mail that cannot be sent does not undo the invitation. */
    InvitationIssue deliver(Issued issued) {
        Invitation invitation = issued.invitation();
        String link = links.invitation(invitation.getLanguage(), issued.token());
        return new InvitationIssue(invitation, link, mailer.send(invitation, link));
    }

    /** Pending or expired: an expired invitation can still be sent again or cancelled. */
    static void requirePending(Invitation invitation) {
        if (invitation.getStatus() != InvitationStatus.PENDING) {
            throw ApiProblemException.conflict(ProblemCodes.INVITATION_NOT_PENDING);
        }
    }

    private Issued send(Invitation invitation) {
        Instant now = Instant.now(clock);
        String token = InvitationTokens.generate();
        invitation.setTokenHash(InvitationTokens.hash(token));
        invitation.setExpiresAt(now.plus(properties.validity()));
        invitation.setSentCount(invitation.getSentCount() + 1);
        invitation.setLastSentAt(now);
        invitation.setSentBy(tenantContext.currentUserId().orElse(null));
        return new Issued(invitationRepository.saveAndFlush(invitation), token);
    }
}
