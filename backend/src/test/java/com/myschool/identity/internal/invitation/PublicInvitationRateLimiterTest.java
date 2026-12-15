package com.myschool.identity.internal.invitation;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.web.RateLimitedException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** F-004 design 6.6: global per-instance budget of public invitation operations. */
class PublicInvitationRateLimiterTest {

    private static final Instant T0 = Instant.parse("2026-12-15T10:00:10Z");

    // design 6.6: over budget -> 429 with Retry-After up to the next minute; resets each minute
    @Test
    void acquire_overBudget_rateLimitedUntilNextWindow() {
        MutableClock clock = new MutableClock(T0);
        PublicInvitationRateLimiter limiter = new PublicInvitationRateLimiter(
                clock,
                new InvitationProperties(Duration.ofDays(7), Duration.ofHours(24), Duration.ofMinutes(5), "web", 2));

        limiter.acquire();
        limiter.acquire();
        assertThatThrownBy(limiter::acquire)
                .isInstanceOf(RateLimitedException.class)
                .hasFieldOrPropertyWithValue("retryAfterSeconds", 50L)
                .hasFieldOrPropertyWithValue("code", "request.rateLimited");

        clock.instant = T0.plusSeconds(55);
        assertThatCode(limiter::acquire).doesNotThrowAnyException();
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
