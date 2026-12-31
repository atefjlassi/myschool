package com.myschool.identity.internal.invitation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.domain.AccountBindings;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.identity.internal.invitation.InvitationTokenLookup.TokenMatch;
import com.myschool.identity.internal.invitation.PublicInvitationService.AcceptingUser;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.identity.internal.staff.StaffAccessEvents;
import com.myschool.identity.internal.staff.StaffGrants;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.RateLimitedException;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * F-004 AC-3 / AC-4 / AC-5 / design 6.4..6.5: email match rule of acceptance, and the re-checks done on
 * the locked invitation row (token still current, state, account-email cooldown reservation).
 */
class PublicInvitationServiceTest {

    private static final UUID USER = UUID.randomUUID();
    private static final UUID TENANT = UUID.randomUUID();
    private static final UUID INVITATION = UUID.randomUUID();
    private static final String EMAIL = "owner@example.tn";
    private static final Instant NOW = Instant.parse("2026-12-15T10:00:00Z");

    private final InvitationTokenLookup lookup = mock(InvitationTokenLookup.class);
    private final InvitationRepository invitations = mock(InvitationRepository.class);
    private final MembershipQueries memberships = mock(MembershipQueries.class);
    private final StaffGrants staffGrants = mock(StaffGrants.class);
    private final StaffAccessEvents staffEvents = mock(StaffAccessEvents.class);
    private final AccountBindings accountBindings = mock(AccountBindings.class);
    private final OrganizationApi organizations = mock(OrganizationApi.class);
    private final KeycloakUserAdminClient keycloak = mock(KeycloakUserAdminClient.class);
    private final TenantContext tenantContext = mock(TenantContext.class);
    private final AuditLog auditLog = mock(AuditLog.class);
    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private final InvitationProperties properties = new InvitationProperties(
            Duration.ofDays(7), Duration.ofHours(24), Duration.ofMinutes(5), "myschool-invitations", 300, 60);

    private PublicInvitationService service;

    @BeforeEach
    void setUp() {
        service = new PublicInvitationService(
                lookup,
                invitations,
                memberships,
                staffGrants,
                staffEvents,
                accountBindings,
                organizations,
                keycloak,
                tenantContext,
                auditLog,
                events,
                new InvitationLinks("http://localhost:3000"),
                properties,
                new PublicInvitationRateLimiter(clock, properties),
                clock);
        given(tenantContext.runInTenant(any(), anyString(), any()))
                .willAnswer(call -> call.<Supplier<?>>getArgument(2).get());
        given(auditLog.guard(any(), any()))
                .willAnswer(call -> call.<Supplier<?>>getArgument(1).get());
        given(organizations.findStatus(TENANT)).willReturn(Optional.of(OrganizationStatus.ACTIVE));
    }

    // AC-3: same email (case-insensitive) and verified
    @Test
    void emailMatches_sameVerifiedEmail_true() {
        assertThat(PublicInvitationService.emailMatches(
                        new AcceptingUser(USER, " Owner@Example.TN", true), "owner@example.tn"))
                .isTrue();
    }

    // AC-3: unverified, different or missing email -> no match (403 invitation.emailMismatch)
    @Test
    void emailMatches_unverifiedOrDifferent_false() {
        assertThat(PublicInvitationService.emailMatches(
                        new AcceptingUser(USER, "owner@example.tn", false), "owner@example.tn"))
                .isFalse();
        assertThat(PublicInvitationService.emailMatches(
                        new AcceptingUser(USER, "other@example.tn", true), "owner@example.tn"))
                .isFalse();
        assertThat(PublicInvitationService.emailMatches(new AcceptingUser(USER, null, true), "owner@example.tn"))
                .isFalse();
    }

    @Test
    void acceptingUser_toString_hidesEmail() {
        assertThat(new AcceptingUser(USER, "owner@example.tn", true).toString()).doesNotContain("owner@");
    }

    // AC-5 (review): a resend rotated the token between lookup and lock -> old link 404, nothing sent
    @Test
    void requestAccount_tokenRotatedBeforeLock_404AndKeycloakNotCalled() {
        String oldToken = InvitationTokens.generate();
        given(lookup.find(oldToken)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION))
                .willReturn(Optional.of(locked(InvitationTokens.generate(), InvitationStatus.PENDING, null)));

        assertThatThrownBy(() -> service.requestAccount(oldToken))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("code", "invitation.notFound");
        verifyNoInteractions(keycloak);
        verify(invitations, never()).saveAndFlush(any());
    }

    // AC-5 (review): a resend rotated the token between lookup and lock -> old link 404, no membership
    @Test
    void accept_tokenRotatedBeforeLock_404AndNothingWritten() {
        String oldToken = InvitationTokens.generate();
        given(lookup.find(oldToken)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION))
                .willReturn(Optional.of(locked(InvitationTokens.generate(), InvitationStatus.PENDING, null)));

        assertThatThrownBy(() -> service.accept(oldToken, new AcceptingUser(USER, EMAIL, true)))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("code", "invitation.notFound");
        verifyNoInteractions(staffGrants, staffEvents, events);
        verify(invitations, never()).saveAndFlush(any());
    }

    // F-006 AC-6: the pre-check refuses -> 409, no membership read or written, no event
    @Test
    void accept_accountBoundElsewhere_409BeforeAnyMembershipWrite() {
        String token = InvitationTokens.generate();
        given(lookup.find(token)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION)).willReturn(Optional.of(pendingInTenant(token)));
        given(accountBindings.allows(any(), any(), any())).willReturn(false);

        assertThatThrownBy(() -> service.accept(token, new AcceptingUser(USER, EMAIL, true)))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.CONFLICT)
                .hasFieldOrPropertyWithValue("code", "invitation.accountInOtherOrganization");
        verify(accountBindings).allows(USER, TENANT, Role.OWNER);
        verifyNoInteractions(staffGrants, staffEvents, events);
        verify(invitations, never()).saveAndFlush(any());
    }

    // F-006 AC-6: the email check comes first: a mismatching account never learns the binding bit
    @Test
    void accept_emailMismatch_bindingNotChecked() {
        String token = InvitationTokens.generate();
        given(lookup.find(token)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION)).willReturn(Optional.of(pendingInTenant(token)));

        assertThatThrownBy(() -> service.accept(token, new AcceptingUser(USER, "other@example.tn", true)))
                .hasFieldOrPropertyWithValue("code", "invitation.emailMismatch");
        verifyNoInteractions(accountBindings);
    }

    // F-006 design 4 race net: the database guard refuses at flush -> same 409
    @Test
    void accept_databaseGuardRefusesAtFlush_409() {
        String token = InvitationTokens.generate();
        given(lookup.find(token)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION)).willReturn(Optional.of(pendingInTenant(token)));
        given(accountBindings.allows(any(), any(), any())).willReturn(true);
        given(staffGrants.give(any(), any(), any(), any()))
                .willThrow(new DataIntegrityViolationException(
                        "x",
                        new SQLException(
                                "ERROR: account is bound to another organization (ADR-0013): violates check"
                                        + " constraint \"ck_account_binding_staff_single_org\"",
                                "23514")));

        assertThatThrownBy(() -> service.accept(token, new AcceptingUser(USER, EMAIL, true)))
                .hasFieldOrPropertyWithValue("code", "invitation.accountInOtherOrganization");
        verifyNoInteractions(events);
        verify(invitations, never()).saveAndFlush(any());
    }

    // F-006: any other integrity violation keeps its current handling (rethrown)
    @Test
    void accept_otherIntegrityViolation_rethrown() {
        String token = InvitationTokens.generate();
        given(lookup.find(token)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION)).willReturn(Optional.of(pendingInTenant(token)));
        given(accountBindings.allows(any(), any(), any())).willReturn(true);
        DataIntegrityViolationException other =
                new DataIntegrityViolationException("x", new SQLException("unique", "23505"));
        given(staffGrants.give(any(), any(), any(), any())).willThrow(other);

        assertThatThrownBy(() -> service.accept(token, new AcceptingUser(USER, EMAIL, true)))
                .isSameAs(other);
    }

    // AC-5: revoked between lookup and lock -> 410 invitation.revoked, Keycloak not called
    @Test
    void requestAccount_revokedOnLockedRow_410() {
        String token = InvitationTokens.generate();
        given(lookup.find(token)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION))
                .willReturn(Optional.of(locked(token, InvitationStatus.REVOKED, null)));

        assertThatThrownBy(() -> service.requestAccount(token))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("status", HttpStatus.GONE)
                .hasFieldOrPropertyWithValue("code", "invitation.revoked");
        verifyNoInteractions(keycloak);
    }

    // AC-3: the cooldown is decided on the locked row (a concurrent request reserved it after our lookup)
    @Test
    void requestAccount_cooldownReservedAfterLookup_429AndKeycloakNotCalled() {
        String token = InvitationTokens.generate();
        given(lookup.find(token)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION))
                .willReturn(Optional.of(locked(token, InvitationStatus.PENDING, NOW.minusSeconds(10))));

        assertThatThrownBy(() -> service.requestAccount(token))
                .isInstanceOf(RateLimitedException.class)
                .hasFieldOrPropertyWithValue("retryAfterSeconds", 290L);
        verifyNoInteractions(keycloak);
    }

    // AC-3: Keycloak down -> the reservation is released (previous send time restored), no audit
    @Test
    void requestAccount_keycloakFails_previousSendTimeRestored() {
        String token = InvitationTokens.generate();
        Instant previous = NOW.minus(Duration.ofMinutes(10));
        Invitation invitation = locked(token, InvitationStatus.PENDING, previous);
        given(lookup.find(token)).willReturn(Optional.of(match(previous)));
        given(invitations.findByIdForUpdate(INVITATION)).willReturn(Optional.of(invitation));
        given(keycloak.findUserIdByEmail(EMAIL))
                .willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, "identity.providerUnavailable", "down"));

        assertThatThrownBy(() -> service.requestAccount(token))
                .isInstanceOf(ApiProblemException.class)
                .hasFieldOrPropertyWithValue("code", "identity.providerUnavailable");
        assertThat(invitation.getAccountEmailSentAt()).isEqualTo(previous);
        verify(auditLog, never()).record(any());
    }

    // AC-3: success -> send time reserved before Keycloak, Keycloak called once, audited
    @Test
    void requestAccount_success_reservesSendTimeAndAudits() {
        String token = InvitationTokens.generate();
        Invitation invitation = locked(token, InvitationStatus.PENDING, null);
        given(lookup.find(token)).willReturn(Optional.of(match(null)));
        given(invitations.findByIdForUpdate(INVITATION)).willReturn(Optional.of(invitation));
        given(keycloak.findUserIdByEmail(EMAIL)).willReturn(Optional.of("kc-1"));

        service.requestAccount(token);

        assertThat(invitation.getAccountEmailSentAt()).isEqualTo(NOW);
        verify(keycloak)
                .executeActionsEmail(
                        "kc-1",
                        List.of(KeycloakUserAdminClient.UPDATE_PASSWORD),
                        "myschool-invitations",
                        "http://localhost:3000/fr/invitations/" + token + "/accept",
                        86400);
        verify(auditLog).record(any());
    }

    private static TokenMatch match(Instant accountEmailSentAt) {
        return new TokenMatch(
                INVITATION,
                TENANT,
                EMAIL,
                Role.OWNER,
                "fr",
                InvitationStatus.PENDING,
                NOW.plus(Duration.ofDays(1)),
                accountEmailSentAt,
                null);
    }

    /** A pending OWNER invitation of {@code TENANT} (tenantId is set by Hibernate in production). */
    private static Invitation pendingInTenant(String token) {
        Invitation invitation = locked(token, InvitationStatus.PENDING, null);
        ReflectionTestUtils.setField(invitation, "tenantId", TENANT);
        return invitation;
    }

    private static Invitation locked(String token, InvitationStatus status, Instant accountEmailSentAt) {
        return Invitation.builder()
                .email(EMAIL)
                .role(Role.OWNER)
                .language("fr")
                .tokenHash(InvitationTokens.hash(token))
                .status(status)
                .expiresAt(NOW.plus(Duration.ofDays(1)))
                .accountEmailSentAt(accountEmailSentAt)
                .build();
    }
}
