package com.myschool.identity.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/**
 * F-004 AC-3 / design 6.4: public account setup: Keycloak user creation when needed, then
 * execute-actions email redirecting to the accept page; neutral 202; throttled; audited (ANONYMOUS).
 * Keycloak itself: {@code KeycloakInvitationIT}.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class InvitationAccountIT {

    private static final String EMAIL = "invitee@example.tn";

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    @MockitoBean
    private KeycloakUserAdminClient keycloak;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-3: unknown email -> user created, UPDATE_PROFILE + UPDATE_PASSWORD, redirect to accept, 24 h
    @Test
    void account_unknownEmail_createsUserAndSendsProfileAndPasswordActions() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "ar");
        given(keycloak.findUserIdByEmail(EMAIL)).willReturn(Optional.empty());
        given(keycloak.createUser(EMAIL, "ar")).willReturn("kc-new");

        assertThat(account(invitation.token())).hasStatus(HttpStatus.ACCEPTED);

        verify(keycloak).createUser(EMAIL, "ar");
        verify(keycloak)
                .executeActionsEmail(
                        "kc-new",
                        List.of("UPDATE_PROFILE", "UPDATE_PASSWORD"),
                        "myschool-invitations",
                        "http://localhost:3000/ar/invitations/" + invitation.token() + "/accept",
                        86400);
        assertThat(InvitationFixture.row(fixture, invitation.id()).get("account_email_sent_at"))
                .isNotNull();
        assertThat(fixture.auditRows("invitation.accountRequested"))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry("outcome", "ok")
                        .containsEntry("actor_type", "ANONYMOUS")
                        .containsEntry("actor_user_id", null)
                        .containsEntry("platform_scope", false)
                        .containsEntry("tenant_id", ORG_A)
                        .containsEntry("target_id", invitation.id()));
        InvitationFixture.assertAuditHasNoPersonalData(fixture, List.of(invitation.token()));
    }

    // AC-3 / AC-4: existing account -> no second account, password (re)set action only; same 202
    @Test
    void account_existingEmail_onlyUpdatePassword() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        given(keycloak.findUserIdByEmail(EMAIL)).willReturn(Optional.of("kc-1"));

        assertThat(account(invitation.token())).hasStatus(HttpStatus.ACCEPTED);

        verify(keycloak, never()).createUser(anyString(), anyString());
        verify(keycloak)
                .executeActionsEmail(
                        "kc-1",
                        List.of("UPDATE_PASSWORD"),
                        "myschool-invitations",
                        "http://localhost:3000/fr/invitations/" + invitation.token() + "/accept",
                        86400);
    }

    // AC-3: one request per invitation every 5 minutes
    @Test
    void account_twiceWithinCooldown_429WithRetryAfter() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        given(keycloak.findUserIdByEmail(EMAIL)).willReturn(Optional.of("kc-1"));
        account(invitation.token());

        MvcTestResult second = account(invitation.token());

        assertProblem(second, HttpStatus.TOO_MANY_REQUESTS, "request.rateLimited");
        assertThat(Integer.parseInt(second.getResponse().getHeader("Retry-After")))
                .isBetween(1, 300);
        verify(keycloak, times(1)).findUserIdByEmail(EMAIL);
    }

    // AC-3: Keycloak down -> 503, nothing recorded, the user can retry
    @Test
    void account_keycloakDown_503AndNothingRecorded() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        given(keycloak.findUserIdByEmail(EMAIL))
                .willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, "identity.providerUnavailable", "down"));

        assertProblem(account(invitation.token()), HttpStatus.SERVICE_UNAVAILABLE, "identity.providerUnavailable");
        assertThat(InvitationFixture.row(fixture, invitation.id()).get("account_email_sent_at"))
                .isNull();
        assertThat(fixture.auditRows("invitation.accountRequested")).isEmpty();
    }

    // AC-3 (review): Keycloak down after an earlier (expired-cooldown) send -> the previous send time
    // is restored, so the cooldown does not start on a failed request
    @Test
    void account_keycloakDown_previousSendTimeRestored() {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        Instant previous = Instant.now().minus(Duration.ofMinutes(10)).truncatedTo(ChronoUnit.MICROS);
        fixture.asOwner(() -> fixture.owner()
                .sql("UPDATE invitation SET account_email_sent_at = ? WHERE id = ?")
                .params(Timestamp.from(previous), invitation.id())
                .update());
        given(keycloak.findUserIdByEmail(EMAIL))
                .willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, "identity.providerUnavailable", "down"));

        assertProblem(account(invitation.token()), HttpStatus.SERVICE_UNAVAILABLE, "identity.providerUnavailable");

        assertThat(((Timestamp) InvitationFixture.row(fixture, invitation.id()).get("account_email_sent_at"))
                        .toInstant())
                .isEqualTo(previous);
        assertThat(fixture.auditRows("invitation.accountRequested")).isEmpty();
    }

    // AC-3 (review): two concurrent requests for the same invitation -> one 202, one 429, a single
    // Keycloak call (the cooldown slot is reserved on the locked row before Keycloak is called)
    @Test
    void account_concurrentRequests_one202One429SingleKeycloakCall() throws Exception {
        InvitationFixture.Created invitation = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        given(keycloak.findUserIdByEmail(EMAIL)).willAnswer(call -> {
            Thread.sleep(500); // keeps the first request inside Keycloak while the second one arrives
            return Optional.of("kc-1");
        });
        CyclicBarrier start = new CyclicBarrier(2);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> call = () -> {
                start.await(10, TimeUnit.SECONDS);
                return account(invitation.token()).getResponse().getStatus();
            };
            Future<Integer> first = pool.submit(call);
            Future<Integer> second = pool.submit(call);

            assertThat(List.of(first.get(30, TimeUnit.SECONDS), second.get(30, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(202, 429);
        } finally {
            pool.shutdownNow();
        }
        verify(keycloak, times(1)).findUserIdByEmail(EMAIL);
        verify(keycloak, times(1)).executeActionsEmail(anyString(), anyList(), anyString(), anyString(), anyLong());
        assertThat(fixture.auditRows("invitation.accountRequested")).hasSize(1);
    }

    // AC-5: expired link -> 410, Keycloak not called
    @Test
    void account_expired_410AndKeycloakNotCalled() {
        InvitationFixture.Created invitation = InvitationFixture.insert(
                fixture, ORG_A, EMAIL, "fr", Instant.now().minusSeconds(1));

        assertProblem(account(invitation.token()), HttpStatus.GONE, "invitation.expired");
        verifyNoInteractions(keycloak);
    }

    // AC-5: revoked -> 410 invitation.revoked; suspended organization -> 409
    @Test
    void account_revokedOrSuspended_refused() {
        InvitationFixture.Created revoked = InvitationFixture.pending(fixture, ORG_A, EMAIL, "fr");
        InvitationFixture.revoke(fixture, revoked.id());
        InvitationFixture.Created other = InvitationFixture.pending(fixture, ORG_A, "other@example.tn", "fr");
        fixture.setOrganizationStatus(ORG_A, "SUSPENDED");

        assertProblem(account(revoked.token()), HttpStatus.GONE, "invitation.revoked");
        assertProblem(account(other.token()), HttpStatus.CONFLICT, "invitation.organizationUnavailable");
        verifyNoInteractions(keycloak);
    }

    @Test
    void account_unknownToken_404() {
        assertProblem(account(InvitationFixture.newToken()), HttpStatus.NOT_FOUND, "invitation.notFound");
    }

    private MvcTestResult account(String token) {
        return mvc.post().uri("/api/v1/invitations/{token}/account", token).exchange();
    }
}
