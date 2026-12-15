package com.myschool.identity.internal.invitation;

import static com.myschool.identity.internal.invitation.InvitationAuditActions.TARGET_INVITATION;

import com.myschool.identity.MembershipChanged;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.Membership;
import com.myschool.identity.internal.domain.MembershipRepository;
import com.myschool.identity.internal.domain.MembershipStatus;
import com.myschool.identity.internal.domain.Role;
import com.myschool.identity.internal.invitation.InvitationTokenLookup.TokenMatch;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationSummary;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.shared.web.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Invitation links opened by invitees (F-004 AC-3..AC-5, design 6.3..6.5, ADR-0011): public preview,
 * public account setup (Keycloak user + execute-actions email) and authenticated acceptance (OWNER
 * membership in the invitation's tenant via {@code runInTenant}, after the token hash matched).
 */
@Service
@RequiredArgsConstructor
public class PublicInvitationService {

    static final String REASON_ACCOUNT = "invitation: account setup";
    static final String REASON_ACCEPT = "invitation: accept";

    private final InvitationTokenLookup lookup;
    private final InvitationRepository invitationRepository;
    private final MembershipRepository membershipRepository;
    private final OrganizationApi organizationApi;
    private final KeycloakUserAdminClient keycloak;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final ApplicationEventPublisher events;
    private final InvitationLinks links;
    private final InvitationProperties properties;
    private final PublicInvitationRateLimiter rateLimiter;
    private final Clock clock;

    public enum State {
        VALID,
        EXPIRED,
        ACCEPTED,
        REVOKED,
        ORGANIZATION_UNAVAILABLE
    }

    /** Preview: organization and expiry only when {@code VALID} (an old leaked link reveals nothing). */
    public record Preview(
            State state,
            Role role,
            String language,
            @Nullable OrganizationSummary organization,
            @Nullable Instant expiresAt) {}

    /** The signed-in user accepting: our user id and the token's {@code email} / {@code email_verified}. */
    public record AcceptingUser(UUID userId, @Nullable String email, boolean emailVerified) {

        @Override
        public String toString() {
            return "AcceptingUser[userId=" + userId + "]";
        }
    }

    public record Acceptance(UUID organizationId, Role role) {}

    /** AC-5: malformed/unknown token → {@code 404 invitation.notFound}. Nothing is written. */
    public Preview preview(String token) {
        rateLimiter.acquire();
        TokenMatch match = find(token);
        State state = state(match);
        if (state != State.VALID) {
            return new Preview(state, match.role(), match.language(), null, null);
        }
        OrganizationSummary organization =
                organizationApi.findSummary(match.tenantId()).orElseThrow(PublicInvitationService::notFound);
        return new Preview(state, match.role(), match.language(), organization, match.expiresAt());
    }

    /**
     * AC-3: asks Keycloak to email a "choose your password" link (creating the user first if no account
     * has the invited email). Neutral: same result whether the account existed. Throttled per invitation.
     */
    public void requestAccount(String token) {
        rateLimiter.acquire();
        TokenMatch match = find(token);
        requireValid(match);
        Instant now = Instant.now(clock);
        Duration cooldown = properties.accountEmailCooldown();
        if (match.accountEmailSentAt() != null
                && match.accountEmailSentAt().plus(cooldown).isAfter(now)) {
            long retryAfter = Duration.between(now, match.accountEmailSentAt().plus(cooldown))
                    .toSeconds();
            throw new RateLimitedException(retryAfter, "Account email already requested recently");
        }

        // Keycloak first, outside any DB transaction; a failure (503) records nothing, the user retries.
        Optional<String> existing = keycloak.findUserIdByEmail(match.email());
        String keycloakId = existing.orElseGet(() -> keycloak.createUser(match.email(), match.language()));
        List<String> actions = existing.isPresent()
                ? List.of(KeycloakUserAdminClient.UPDATE_PASSWORD)
                : List.of(KeycloakUserAdminClient.UPDATE_PROFILE, KeycloakUserAdminClient.UPDATE_PASSWORD);
        keycloak.executeActionsEmail(
                keycloakId,
                actions,
                properties.keycloakClientId(),
                links.accept(match.language(), token),
                properties.accountEmailLifespan().toSeconds());

        tenantContext.runInTenant(match.tenantId(), REASON_ACCOUNT, () -> {
            Invitation invitation =
                    invitationRepository.findByIdForUpdate(match.id()).orElseThrow(PublicInvitationService::notFound);
            invitation.setAccountEmailSentAt(Instant.now(clock));
            invitationRepository.saveAndFlush(invitation);
            auditLog.record(AuditEntry.builder(InvitationAuditActions.ACCOUNT_REQUESTED)
                    .tenantId(match.tenantId())
                    .target(TARGET_INVITATION, match.id())
                    .build());
            return null;
        });
    }

    /**
     * AC-3 / AC-4: adds (or reactivates, or keeps) the OWNER membership and marks the invitation used,
     * in one transaction with the audit event. Repeating by the same user after success is a no-op.
     */
    public Acceptance accept(String token, AcceptingUser user) {
        TokenMatch match = find(token);
        AuditEntry template = AuditEntry.builder(InvitationAuditActions.ACCEPTED)
                .tenantId(match.tenantId())
                .target(TARGET_INVITATION, match.id())
                .build();
        return auditLog.guard(
                template,
                () -> tenantContext.runInTenant(match.tenantId(), REASON_ACCEPT, () -> {
                    Invitation invitation = invitationRepository
                            .findByIdForUpdate(match.id())
                            .orElseThrow(PublicInvitationService::notFound);
                    Instant now = Instant.now(clock);
                    if (invitation.getStatus() == InvitationStatus.REVOKED) {
                        throw gone(ProblemCodes.INVITATION_REVOKED);
                    }
                    if (invitation.getStatus() == InvitationStatus.ACCEPTED) {
                        if (Objects.equals(invitation.getAcceptedBy(), user.userId())) {
                            return new Acceptance(invitation.getTenantId(), invitation.getRole());
                        }
                        throw gone(ProblemCodes.INVITATION_ALREADY_USED);
                    }
                    if (invitation.isExpired(now)) {
                        throw gone(ProblemCodes.INVITATION_EXPIRED);
                    }
                    if (!organizationOpen(invitation.getTenantId())) {
                        throw organizationUnavailable();
                    }
                    if (!emailMatches(user, invitation.getEmail())) {
                        throw new ApiProblemException(
                                HttpStatus.FORBIDDEN,
                                ProblemCodes.INVITATION_EMAIL_MISMATCH,
                                "Signed-in email is not the invited one or is not verified");
                    }
                    grantMembership(user.userId(), invitation.getRole());
                    invitation.setStatus(InvitationStatus.ACCEPTED);
                    invitation.setAcceptedAt(now);
                    invitation.setAcceptedBy(user.userId());
                    invitationRepository.saveAndFlush(invitation);
                    auditLog.record(template);
                    events.publishEvent(new MembershipChanged(invitation.getTenantId(), user.userId()));
                    return new Acceptance(invitation.getTenantId(), invitation.getRole());
                }));
    }

    private void grantMembership(UUID userId, Role role) {
        Optional<Membership> existing = membershipRepository.findByUserIdAndRoleAndEstablishmentIdIsNull(userId, role);
        if (existing.isPresent()) {
            Membership membership = existing.get();
            if (membership.getStatus() != MembershipStatus.ACTIVE) {
                membership.setStatus(MembershipStatus.ACTIVE);
                membershipRepository.saveAndFlush(membership);
            }
            return;
        }
        membershipRepository.saveAndFlush(Membership.builder()
                .userId(userId)
                .role(role)
                .establishmentId(null)
                .status(MembershipStatus.ACTIVE)
                .build());
    }

    static boolean emailMatches(AcceptingUser user, String invitedEmail) {
        return user.emailVerified()
                && user.email() != null
                && user.email().strip().toLowerCase(Locale.ROOT).equals(invitedEmail);
    }

    private TokenMatch find(String token) {
        return lookup.find(token).orElseThrow(PublicInvitationService::notFound);
    }

    State state(TokenMatch match) {
        if (match.status() == InvitationStatus.REVOKED) {
            return State.REVOKED;
        }
        if (match.status() == InvitationStatus.ACCEPTED) {
            return State.ACCEPTED;
        }
        if (match.isExpired(Instant.now(clock))) {
            return State.EXPIRED;
        }
        return organizationOpen(match.tenantId()) ? State.VALID : State.ORGANIZATION_UNAVAILABLE;
    }

    private void requireValid(TokenMatch match) {
        switch (state(match)) {
            case VALID -> {}
            case EXPIRED -> throw gone(ProblemCodes.INVITATION_EXPIRED);
            case ACCEPTED -> throw gone(ProblemCodes.INVITATION_ALREADY_USED);
            case REVOKED -> throw gone(ProblemCodes.INVITATION_REVOKED);
            case ORGANIZATION_UNAVAILABLE -> throw organizationUnavailable();
        }
    }

    private boolean organizationOpen(UUID organizationId) {
        return organizationApi
                .findStatus(organizationId)
                .map(OrganizationStatus::isOpen)
                .orElse(false);
    }

    private static ApiProblemException notFound() {
        return new ApiProblemException(HttpStatus.NOT_FOUND, ProblemCodes.INVITATION_NOT_FOUND, "Invitation not found");
    }

    private static ApiProblemException gone(String code) {
        return new ApiProblemException(HttpStatus.GONE, code, "Invitation can no longer be used");
    }

    private static ApiProblemException organizationUnavailable() {
        return new ApiProblemException(
                HttpStatus.CONFLICT,
                ProblemCodes.INVITATION_ORGANIZATION_UNAVAILABLE,
                "Organization is not TRIAL or ACTIVE");
    }
}
