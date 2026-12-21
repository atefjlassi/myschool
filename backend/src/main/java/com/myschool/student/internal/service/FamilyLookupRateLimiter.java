package com.myschool.student.internal.service;

import com.myschool.shared.web.RateLimitedException;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * Brake on phone lookups (F-102 design 6.4): {@code lookup-rate-limit-per-minute} (default 60) per user,
 * fixed one-minute windows, in memory (single instance in R1, like {@code PublicInvitationRateLimiter}).
 * A rejection logs {@code family_lookup_rate_limited} with no user data beyond the limit.
 */
@Slf4j
@Component
public class FamilyLookupRateLimiter {

    private final Clock clock;
    private final int limitPerMinute;
    private final Map<UUID, long[]> windows = new ConcurrentHashMap<>();

    FamilyLookupRateLimiter(Clock clock, StudentProperties properties) {
        this.clock = clock;
        this.limitPerMinute = properties.lookupRateLimitPerMinute();
    }

    /** Counts one lookup of {@code userId}; {@code 429 request.rateLimited} past the limit. */
    void acquire(UUID userId) {
        long now = Instant.now(clock).getEpochSecond();
        long window = now - Math.floorMod(now, 60);
        long[] state = windows.computeIfAbsent(userId, id -> new long[] {window, 0});
        synchronized (state) {
            if (state[0] != window) {
                state[0] = window;
                state[1] = 0;
            }
            if (state[1] >= limitPerMinute) {
                long retryAfter = window + 60 - now;
                log.atWarn()
                        .addKeyValue("event", "family_lookup_rate_limited")
                        .addKeyValue("limitPerMinute", limitPerMinute)
                        .log("family_lookup_rate_limited limitPerMinute={}", limitPerMinute);
                throw new RateLimitedException(retryAfter, "Family lookup rate limit reached");
            }
            state[1]++;
        }
        if (windows.size() > 10_000) {
            windows.entrySet().removeIf(entry -> entry.getValue()[0] < window);
        }
    }

    /** Tests. */
    public void reset() {
        windows.clear();
    }
}
