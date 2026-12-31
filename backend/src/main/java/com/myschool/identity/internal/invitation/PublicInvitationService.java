package com.myschool.identity.internal.invitation;

import static com.myschool.identity.internal.invitation.InvitationAuditActions.TARGET_INVITATION;

import com.myschool.identity.MembershipChanged;
import com.myschool.identity.internal.domain.AccountBindingViolation;
import com.myschool.identity.internal.domain.AccountBindings;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.invitation.InvitationTokenLookup.TokenMatch;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.identity.internal.staff.StaffAccessEvent.Action;
import com.myschool.identity.internal.staff.StaffAccessEvents;
import com.myschool.identity.internal.staff.StaffAccessRules;
import com.myschool.identity.internal.staff.StaffGrants;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationSummary;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.shared.web.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Invitation links opened by invitees (F-004 AC-3..AC-5, design 6.3..6.5, ADR-0011): public preview,
 * public account setup (Keycloak user + execute-actions email) and authenticated acceptance
 * (membership in the invitation's tenant via {@code runInTenant}, after the token hash matched).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PublicInvitationService {

    static final String REASON_ACCOUNT = "invitation: account setup";
    static final String REASON_ACCEPT = "invitation: accept";

    private final InvitationTokenLookup lookup;
    private final InvitationRepository invitationRepository;
    private final MembershipQueries membershipQueries;
    private final StaffGrants staffGrants;
    private final StaffAccessEvents staffEvents;
    private final AccountBindings accountBindings;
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
        rateLimiter.acquirePreview();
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
     *
     * <p>The cooldown slot is reserved first on the locked row (committed), so concurrent requests see
     * it and get 429; Keycloak is then called outside any DB transaction. If Keycloak fails, the
     * previous {@code account_email_sent_at} is restored so the user can retry immediately.
     */
    public void requestAccount(String token) {
        rateLimiter.acquireAccount();
        TokenMatch match = find(token);
        requireValid(match);
        String tokenHash = InvitationTokens.hash(token);

        Reservation reservation = tenantContext.runInTenant(match.tenantId(), REASON_ACCOUNT, () -> {
            Invitation invitation = lockByToken(match.id(), tokenHash);
            Instant now = Instant.now(clock).truncatedTo(ChronoUnit.MICROS);
            requirePending(invitation, now);
            Instant previous = invitation.getAccountEmailSentAt();
            Duration cooldown = properties.accountEmailCooldown();
            if (previous != null && previous.plus(cooldown).isAfter(now)) {
                long retryAfter = Duration.between(now, previous.plus(cooldown)).toSeconds();
                throw new RateLimitedException(retryAfter, "Account email already requested recently");
            }
            invitation.setAccountEmailSentAt(now);
            invitationRepository.saveAndFlush(invitation);
            return new Reservation(previous, now);
        });

        try {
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
        } catch (RuntimeException e) {
            releaseReservation(match, reservation);
            throw e;
        }

        tenantContext.runInTenant(match.tenantId(), REASON_ACCOUNT, () -> {
            auditLog.record(AuditEntry.builder(InvitationAuditActions.ACCOUNT_REQUESTED)
                    .tenantId(match.tenantId())
                    .target(TARGET_INVITATION, match.id())
                    .build());
            return null;
        });
    }

    /** The cooldown slot taken by one account request: restored to {@code previous} if Keycloak fails. */
    private record Reservation(@Nullable Instant previous, Instant reservedAt) {}

    /** Restores the previous send time, unless another request has since changed it. */
    private void releaseReservation(TokenMatch match, Reservation reservation) {
        try {
            tenantContext.runInTenant(match.tenantId(), REASON_ACCOUNT, () -> {
                invitationRepository.findByIdForUpdate(match.id()).ifPresent(invitation -> {
                    if (reservation.reservedAt().equals(invitation.getAccountEmailSentAt())) {
                        invitation.setAccountEmailSentAt(reservation.previous());
                        invitationRepository.saveAndFlush(invitation);
                    }
                });
                return null;
            });
        } catch (RuntimeException restoreFailure) {
            // The original Keycloak failure is what the caller sees; the slot then expires with the cooldown.
            log.atWarn()
                    .addKeyValue("event", "invitation_account_reservation_release_failed")
                    .addKeyValue("invitationId", match.id())
                    .log("invitation_account_reservation_release_failed invitationId={}", match.id());
        }
    }

    /**
     * AC-3 / AC-4: adds (or reactivates, or keeps) the membership of the invitation and marks the invitation used,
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
                    Invitation invitation = lockByToken(match.id(), InvitationTokens.hash(token));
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
                    requireSenderMayStillGive(invitation);
                    // F-006 AC-6 (ADR-0013): only the owner of the invited mailbox learns the binding bit.
                    if (!accountBindings.allows(user.userId(), invitation.getTenantId(), invitation.getRole())) {
                        throw accountInOtherOrganization();
                    }
                    grantMembership(user.userId(), invitation);
                    invitation.setStatus(InvitationStatus.ACCEPTED);
                    invitation.setAcceptedAt(now);
                    invitation.setAcceptedBy(user.userId());
                    invitationRepository.saveAndFlush(invitation);
                    auditLog.record(template);
                    if (invitation.getRole().isStaff()) {
                        staffEvents.record(Action.INVITATION_ACCEPTED, invitation, user.userId(), user.userId(), now);
                    }
                    events.publishEvent(new MembershipChanged(invitation.getTenantId(), user.userId()));
                    return new Acceptance(invitation.getTenantId(), invitation.getRole());
                }));
    }

    /**
     * AC-19 (F-107): the person who sent a staff invitation must still be allowed to give this access. Their grants are
     * read from the database, not from the cache. An owner invitation comes from the platform.
     */
    private void requireSenderMayStillGive(Invitation invitation) {
        if (!StaffAccessRules.isManaged(invitation.getRole())) {
            return;
        }
        Set<AccessGrant> sender = invitation.getSentBy() == null
                ? Set.of()
                : membershipQueries.activeGrants(invitation.getSentBy(), invitation.getTenantId());
        if (!StaffAccessRules.mayGive(sender, invitation.getRole(), invitation.getEstablishmentId())) {
            throw ApiProblemException.conflict(ProblemCodes.INVITATION_NO_LONGER_VALID);
        }
    }

    /** AC-16 (F-107): for the place of the invitation. */
    private void grantMembership(UUID userId, Invitation invitation) {
        try {
            staffGrants.give(staffGrants.lock(userId), userId, invitation.getRole(), invitation.getEstablishmentId());
        } catch (DataIntegrityViolationException e) {
            // F-006 race net: the database guard refused the membership after the pre-check passed
            if (AccountBindingViolation.matches(e)) {
                throw accountInOtherOrganization();
            }
            throw e;
        }
    }

    static ApiProblemException accountInOtherOrganization() {
        return new ApiProblemException(
                HttpStatus.CONFLICT,
                ProblemCodes.INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION,
                "Account is bound to another organization");
    }

    static boolean emailMatches(AcceptingUser user, String invitedEmail) {
        return user.emailVerified()
                && user.email() != null
                && user.email().strip().toLowerCase(Locale.ROOT).equals(invitedEmail);
    }

    /**
     * Locks the invitation found by token and checks it still carries that token: a resend between the
     * lookup and the lock rotates the hash, and the old link must then be refused (404).
     */
    private Invitation lockByToken(UUID invitationId, String tokenHash) {
        return invitationRepository
                .findByIdForUpdate(invitationId)
                .filter(invitation -> tokenHash.equals(invitation.getTokenHash()))
                .orElseThrow(PublicInvitationService::notFound);
    }

    /** Re-check of {@link #requireValid} on the locked row (state may have changed since the lookup). */
    private void requirePending(Invitation invitation, Instant now) {
        if (invitation.getStatus() == InvitationStatus.REVOKED) {
            throw gone(ProblemCodes.INVITATION_REVOKED);
        }
        if (invitation.getStatus() == InvitationStatus.ACCEPTED) {
            throw gone(ProblemCodes.INVITATION_ALREADY_USED);
        }
        if (invitation.isExpired(now)) {
            throw gone(ProblemCodes.INVITATION_EXPIRED);
        }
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
