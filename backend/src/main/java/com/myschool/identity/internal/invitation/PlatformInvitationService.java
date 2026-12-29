package com.myschool.identity.internal.invitation;

import static com.myschool.identity.internal.invitation.InvitationAuditActions.TARGET_INVITATION;

import com.myschool.identity.internal.domain.AccountBindings;
import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.MembershipRepository;
import com.myschool.identity.internal.domain.MembershipStatus;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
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
 *
 * <p>F-006 AC-8 (ADR-0013 section 3.3): create and resend refuse an email whose Keycloak account is already
 * bound to another organization. Keycloak is looked up outside any DB transaction; unavailable means
 * {@code 503 identity.providerUnavailable} (fail closed).
 *
 * <p>AC-22: both also refuse an account that already has the role here. Its active membership counts, not an
 * earlier accepted invitation: a person whose access was removed can be invited again.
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
    private final AppUserRepository appUserRepository;
    private final AccountBindings accountBindings;
    private final MembershipRepository membershipRepository;
    private final KeycloakUserAdminClient keycloak;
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
            // F-006 review: unlocked status check first, so a closed organization never calls Keycloak
            requireOpen(organizationId);
            String normalized = email.strip().toLowerCase(Locale.ROOT);
            Optional<UUID> account = accountOf(normalized);
            return tenantContext.runAsPlatformInTenant(organizationId, REASON_INVITE, () -> {
                requireOpen(organizationId);
                requireBindable(account, organizationId, role);
                requireNotMember(account, role);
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
            // F-006: read email and role first, so Keycloak is never called inside a DB transaction.
            Invitee invitee = tenantContext.runAsPlatformInTenant(organizationId, REASON_RESEND, () -> {
                Invitation pending = findPending(invitationId, false);
                return new Invitee(pending.getEmail(), pending.getRole());
            });
            // F-006 review: unlocked status check before Keycloak; re-checked on the locked row below
            requireOpen(organizationId);
            Optional<UUID> account = accountOf(invitee.email());
            return tenantContext.runAsPlatformInTenant(organizationId, REASON_RESEND, () -> {
                Invitation invitation = findPending(invitationId, true);
                requireOpen(organizationId);
                requireBindable(account, organizationId, invitee.role());
                requireNotMember(account, invitee.role());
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
                Invitation invitation = findPending(invitationId, true);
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

    /** Email and role of a pending invitation (immutable once created); never logged. */
    private record Invitee(String email, Role role) {

        @Override
        public String toString() {
            return "Invitee[role=" + role + "]";
        }
    }

    /**
     * F-006 design 5.1 / 0: Keycloak id of the email, then our {@code app_user.id}. A Keycloak account
     * without an {@code app_user} row never signed in, so it has no membership (AC-9). Outside any DB
     * transaction ({@code app_user} has no RLS); Keycloak failures are {@code 503}.
     */
    private Optional<UUID> accountOf(String email) {
        return keycloak.findUserIdByEmail(email)
                .flatMap(appUserRepository::findByKeycloakSub)
                .map(AppUser::getId);
    }

    /** AC-8: refused without storing or sending anything; audited {@code denied} (ProblemCodes.DENIED_CODES). */
    private void requireBindable(Optional<UUID> account, UUID organizationId, Role role) {
        if (account.isPresent() && !accountBindings.allows(account.get(), organizationId, role)) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT,
                    ProblemCodes.INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION,
                    "Invited account is bound to another organization");
        }
    }

    /** AC-22: runs in the organization's scope, so only its own memberships are seen. */
    private void requireNotMember(Optional<UUID> account, Role role) {
        boolean member = account.flatMap(
                        id -> membershipRepository.findByUserIdAndRoleAndEstablishmentIdIsNull(id, role))
                .filter(membership -> membership.getStatus() == MembershipStatus.ACTIVE)
                .isPresent();
        if (member) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT,
                    ProblemCodes.INVITATION_ALREADY_MEMBER,
                    "Invited account already has this role in the organization");
        }
    }

    private Invitation findPending(UUID invitationId, boolean lock) {
        Optional<Invitation> found = lock
                ? invitationRepository.findByIdForUpdate(invitationId)
                : invitationRepository.findById(invitationId);
        Invitation invitation = found.orElseThrow(() -> new ApiProblemException(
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
