package com.myschool.identity.internal.invitation;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.identity.internal.invitation.PublicInvitationService.AcceptingUser;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** F-004 AC-3 / AC-4 / design 6.5: the email match rule of acceptance. */
class PublicInvitationServiceTest {

    private static final UUID USER = UUID.randomUUID();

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
}
