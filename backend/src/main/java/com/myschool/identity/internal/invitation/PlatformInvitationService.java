package com.myschool.identity.internal.invitation;

import static com.myschool.identity.internal.invitation.InvitationAuditActions.TARGET_INVITATION;

import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.Role;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Platform console invitations (F-004 AC-2, AC-6, AC-13, AC-19): writes run in {@code
 * runAsPlatformInTenant} (tenant-owned rows, no RLS bypass), wrapped in {@link AuditLog#guard}; the
 * email is sent after the commit. Not {@code @Transactional}.
 */
@Service
@RequiredArgsConstructor
public class PlatformInvitationService {

    static final String REASON_INVITE = "platform console: invite owner";
    static final String REASON_LIST = "platform console: list invitations";
    static final String REASON_RESEND = "platform console: resend invitation";
    static final String REASON_REVOKE = "platform console: revoke invitation";

    private static final String UNIQUE_VIOLATION = "23505";

    private final InvitationRepository invitationRepository;
    private final OrganizationApi organizationApi;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final InvitationMailer mailer;
    private final InvitationLinks links;
    private final InvitationProperties properties;
    private final Clock clock;

    /** The raw {@code token} is a secret: not in {@link #toString()}. */
    private record Issued(Invitation invitation, String token) {

        @Override
        public String toString() {
            return "Issued[invitationId=" + invitation.getId() + "]";
        }
    }

    /** AC-2: single-use link valid 7 days, emailed in {@code language}, returned once. */
    public InvitationIssue create(UUID organizationId, String email, String language, Role role) {
        AuditEntry template = AuditEntry.builder(InvitationAuditActions.SENT)
                .tenantId(organizationId)
                .target(TARGET_INVITATION, null)
                .build();
        Issued issued = auditLog.guard(template, () -> {
            requireOrganization(organizationId);
            return tenantContext.runAsPlatformInTenant(organizationId, REASON_INVITE, () -> {
                requireOpen(organizationId);
                String normalized = email.strip().toLowerCase(Locale.ROOT);
                if (invitationRepository.existsByEmailAndRoleAndStatus(normalized, role, InvitationStatus.PENDING)) {
                    throw alreadyPending();
                }
                Instant now = Instant.now(clock);
                String token = InvitationTokens.generate();
                Invitation invitation = Invitation.builder()
                        .email(normalized)
                        .role(role)
                        .language(language)
                        .tokenHash(InvitationTokens.hash(token))
                        .status(InvitationStatus.PENDING)
                        .expiresAt(now.plus(properties.validity()))
                        .sentCount(1)
                        .lastSentAt(now)
                        .build();
                Invitation saved = saveAndFlush(invitation);
                auditLog.record(template.withTargetId(saved.getId()));
                return new Issued(saved, token);
            });
        });
        return deliver(issued);
    }

    /** Newest first, any status (EXPIRED is computed by the web layer). */
    public Page<Invitation> list(UUID organizationId, int page, int size) {
        requireOrganization(organizationId);
        return tenantContext.runAsPlatformInTenant(
                organizationId, REASON_LIST, () -> invitationRepository.findPage(PageRequest.of(page, size)));
    }

    /** AC-6: new token (the old link dies), new validity, {@code sentCount + 1}, email again. */
    public InvitationIssue resend(UUID organizationId, UUID invitationId) {
        AuditEntry template = AuditEntry.builder(InvitationAuditActions.RESENT)
                .tenantId(organizationId)
                .target(TARGET_INVITATION, invitationId)
                .build();
        Issued issued = auditLog.guard(template, () -> {
            requireOrganization(organizationId);
            return tenantContext.runAsPlatformInTenant(organizationId, REASON_RESEND, () -> {
                Invitation invitation = findPending(invitationId);
                requireOpen(organizationId);
                Instant now = Instant.now(clock);
                String token = InvitationTokens.generate();
                invitation.setTokenHash(InvitationTokens.hash(token));
                invitation.setExpiresAt(now.plus(properties.validity()));
                invitation.setSentCount(invitation.getSentCount() + 1);
                invitation.setLastSentAt(now);
                invitation.setAccountEmailSentAt(null);
                Invitation saved = invitationRepository.saveAndFlush(invitation);
                auditLog.record(template);
                return new Issued(saved, token);
            });
        });
        return deliver(issued);
    }

    /** AC-6: a pending (possibly expired) invitation becomes {@code REVOKED}. */
    public Invitation revoke(UUID organizationId, UUID invitationId) {
        AuditEntry template = AuditEntry.builder(InvitationAuditActions.REVOKED)
                .tenantId(organizationId)
                .target(TARGET_INVITATION, invitationId)
                .build();
        return auditLog.guard(template, () -> {
            requireOrganization(organizationId);
            return tenantContext.runAsPlatformInTenant(organizationId, REASON_REVOKE, () -> {
                Invitation invitation = findPending(invitationId);
                invitation.setStatus(InvitationStatus.REVOKED);
                invitation.setRevokedAt(Instant.now(clock));
                invitation.setRevokedBy(tenantContext.currentUserId().orElse(null));
                Invitation saved = invitationRepository.saveAndFlush(invitation);
                auditLog.record(template);
                return saved;
            });
        });
    }

    private InvitationIssue deliver(Issued issued) {
        Invitation invitation = issued.invitation();
        String link = links.invitation(invitation.getLanguage(), issued.token());
        boolean sent = mailer.send(invitation, link);
        return new InvitationIssue(invitation, link, sent);
    }

    private Invitation findPending(UUID invitationId) {
        Invitation invitation = invitationRepository
                .findByIdForUpdate(invitationId)
                .orElseThrow(() -> new ApiProblemException(
                        HttpStatus.NOT_FOUND, ProblemCodes.INVITATION_NOT_FOUND, "Invitation not found"));
        if (invitation.getStatus() != InvitationStatus.PENDING) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT, ProblemCodes.INVITATION_NOT_PENDING, "Invitation is not pending");
        }
        return invitation;
    }

    /** Checked before entering the tenant: shared does not read platform's table (design 4.1). */
    private void requireOrganization(UUID organizationId) {
        if (organizationApi.findStatus(organizationId).isEmpty()) {
            throw new ApiProblemException(
                    HttpStatus.NOT_FOUND, ProblemCodes.ORGANIZATION_NOT_FOUND, "Organization not found");
        }
    }

    private void requireOpen(UUID organizationId) {
        boolean open = organizationApi
                .findStatus(organizationId)
                .map(OrganizationStatus::isOpen)
                .orElse(false);
        if (!open) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT,
                    ProblemCodes.INVITATION_ORGANIZATION_UNAVAILABLE,
                    "Organization is not TRIAL or ACTIVE");
        }
    }

    private Invitation saveAndFlush(Invitation invitation) {
        try {
            return invitationRepository.saveAndFlush(invitation);
        } catch (DataIntegrityViolationException e) {
            if (e.getMostSpecificCause() instanceof SQLException sql && UNIQUE_VIOLATION.equals(sql.getSQLState())) {
                throw alreadyPending();
            }
            throw e;
        }
    }

    private static ApiProblemException alreadyPending() {
        return new ApiProblemException(
                HttpStatus.CONFLICT, ProblemCodes.INVITATION_ALREADY_PENDING, "A pending invitation exists");
    }
}
