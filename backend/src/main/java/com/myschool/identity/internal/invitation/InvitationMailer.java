package com.myschool.identity.internal.invitation;

import com.myschool.identity.internal.domain.Invitation;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationSummary;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.audit.AuditOutcome;
import com.myschool.shared.logging.LogSafe;
import com.myschool.shared.mail.EmailSender;
import com.myschool.shared.web.ProblemCodes;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * Sends the invitation email after the invitation transaction committed (F-004 design 6.1 step 3).
 * No outbox: the email contains the raw token, which must never be persisted. A failure is reported
 * ({@code false}) and audited as {@code invitation.emailFailed} ({@code mail.deliveryFailed}); the
 * invitation stays valid (copy the link, or resend).
 */
@Slf4j
@Component
@RequiredArgsConstructor
class InvitationMailer {

    private final InvitationEmailRenderer renderer;
    private final EmailSender emailSender;
    private final OrganizationApi organizationApi;
    private final AuditLog auditLog;

    /** @return true when the provider accepted the email */
    boolean send(Invitation invitation, String link) {
        try {
            OrganizationSummary organization = organizationApi
                    .findSummary(invitation.getTenantId())
                    .orElseThrow(() -> new IllegalStateException("Organization of the invitation not found"));
            emailSender.send(renderer.render(
                    invitation.getEmail(),
                    invitation.getLanguage(),
                    invitation.getRole(),
                    organization.legalNameFr(),
                    organization.legalNameAr(),
                    link,
                    invitation.getExpiresAt()));
            log.info("mail_sent tag={} invitationId={}", InvitationEmailRenderer.TAG, invitation.getId());
            return true;
        } catch (RuntimeException e) {
            log.warn(
                    "mail_failed tag={} invitationId={}",
                    InvitationEmailRenderer.TAG,
                    invitation.getId(),
                    LogSafe.sanitize(e));
            auditLog.recordIndependently(AuditEntry.builder(InvitationAuditActions.EMAIL_FAILED)
                    .tenantId(invitation.getTenantId())
                    .target(InvitationAuditActions.TARGET_INVITATION, invitation.getId())
                    .outcome(AuditOutcome.ERROR)
                    .errorCode(ProblemCodes.MAIL_DELIVERY_FAILED)
                    .build());
            return false;
        }
    }
}
