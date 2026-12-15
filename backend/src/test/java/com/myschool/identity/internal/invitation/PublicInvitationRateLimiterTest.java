package com.myschool.identity.internal.invitation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.web.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/** F-004 design 6.6: global per-instance budgets of public invitation operations (preview, account). */
@ExtendWith(OutputCaptureExtension.class)
class PublicInvitationRateLimiterTest {

    private static final Instant T0 = Instant.parse("2026-12-15T10:00:10Z");

    // design 6.6: over budget -> 429 with Retry-After up to the next minute; resets each minute
    @Test
    void acquirePreview_overBudget_rateLimitedUntilNextWindow() {
        MutableClock clock = new MutableClock(T0);
        PublicInvitationRateLimiter limiter = limiter(clock, 2, 1);

        limiter.acquirePreview();
        limiter.acquirePreview();
        assertThatThrownBy(limiter::acquirePreview)
                .isInstanceOf(RateLimitedException.class)
                .hasFieldOrPropertyWithValue("retryAfterSeconds", 50L)
                .hasFieldOrPropertyWithValue("code", "request.rateLimited");

        clock.instant = T0.plusSeconds(55);
        assertThatCode(limiter::acquirePreview).doesNotThrowAnyException();
    }

    // review: separate buckets -> exhausting previews does not block account setup, and vice versa
    @Test
    void acquire_bucketsAreIndependent() {
        PublicInvitationRateLimiter limiter = limiter(new MutableClock(T0), 1, 1);

        limiter.acquirePreview();
        assertThatThrownBy(limiter::acquirePreview).isInstanceOf(RateLimitedException.class);
        assertThatCode(limiter::acquireAccount).doesNotThrowAnyException();
        assertThatThrownBy(limiter::acquireAccount).isInstanceOf(RateLimitedException.class);
    }

    // review: account budget is its own (smaller) limit
    @Test
    void acquireAccount_overAccountBudget_rateLimited() {
        PublicInvitationRateLimiter limiter = limiter(new MutableClock(T0), 300, 2);

        limiter.acquireAccount();
        limiter.acquireAccount();

        assertThatThrownBy(limiter::acquireAccount)
                .isInstanceOf(RateLimitedException.class)
                .hasFieldOrPropertyWithValue("retryAfterSeconds", 50L);
    }

    // review: a rejection logs a structured warning naming the bucket, without token or email
    @Test
    void acquire_rejected_logsBucketOnly(CapturedOutput output) {
        PublicInvitationRateLimiter limiter = limiter(new MutableClock(T0), 1, 1);
        limiter.acquireAccount();

        assertThatThrownBy(limiter::acquireAccount).isInstanceOf(RateLimitedException.class);

        assertThat(output.getAll())
                .contains("public_invitation_rate_limited bucket=account limitPerMinute=1 retryAfterSeconds=50")
                .doesNotContain("@")
                .doesNotContain("token");
    }

    @Test
    void reset_clearsBothBuckets() {
        PublicInvitationRateLimiter limiter = limiter(new MutableClock(T0), 1, 1);
        limiter.acquirePreview();
        limiter.acquireAccount();

        limiter.reset();

        assertThatCode(limiter::acquirePreview).doesNotThrowAnyException();
        assertThatCode(limiter::acquireAccount).doesNotThrowAnyException();
    }

    private static PublicInvitationRateLimiter limiter(Clock clock, int preview, int account) {
        return new PublicInvitationRateLimiter(
                clock,
                new InvitationProperties(
                        Duration.ofDays(7), Duration.ofHours(24), Duration.ofMinutes(5), "web", preview, account));
    }

    private static final class MutableClock extends Clock {
        private Instant instant;

        MutableClock(Instant instant) {
            this.instant = instant;
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
