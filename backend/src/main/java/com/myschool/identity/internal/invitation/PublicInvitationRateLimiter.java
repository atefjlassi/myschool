package com.myschool.identity.internal.invitation;

import com.myschool.shared.web.RateLimitedException;
import java.time.Clock;
import java.time.Instant;
import org.springframework.stereotype.Component;

/**
 * Global budget of public invitation operations per instance and minute (F-004 design 6.6; default
 * 300/min): a backstop behind the BFF's per-IP limits. Fixed one-minute windows.
 */
@Component
public class PublicInvitationRateLimiter {

    private final Clock clock;
    private final int limitPerMinute;
    private long windowStartSecond = Long.MIN_VALUE;
    private int count;

    PublicInvitationRateLimiter(Clock clock, InvitationProperties properties) {
        this.clock = clock;
        this.limitPerMinute = properties.publicRateLimitPerMinute();
    }

    synchronized void acquire() {
        long nowSecond = Instant.now(clock).getEpochSecond();
        long window = nowSecond - Math.floorMod(nowSecond, 60);
        if (window != windowStartSecond) {
            windowStartSecond = window;
            count = 0;
        }
        if (count >= limitPerMinute) {
            throw new RateLimitedException(window + 60 - nowSecond, "Public invitation rate limit reached");
        }
        count++;
    }

    /** Tests. */
    public synchronized void reset() {
        windowStartSecond = Long.MIN_VALUE;
        count = 0;
    }
}
