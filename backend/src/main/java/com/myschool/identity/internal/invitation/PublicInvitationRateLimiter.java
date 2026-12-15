package com.myschool.identity.internal.invitation;

import com.myschool.shared.web.RateLimitedException;
import java.time.Clock;
import java.time.Instant;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * Global budgets of public invitation operations per instance and minute (F-004 design 6.6): a
 * backstop behind the BFF's per-IP limits. One bucket per operation so preview traffic cannot exhaust
 * the account-setup budget and vice versa: preview (default 300/min) and account setup (default
 * 60/min; each call may create a Keycloak user and send an email). Fixed one-minute windows. A
 * rejection logs a {@code public_invitation_rate_limited} warning with the bucket name only (no token,
 * no email).
 */
@Slf4j
@Component
public class PublicInvitationRateLimiter {

    static final String PREVIEW = "preview";
    static final String ACCOUNT = "account";

    private final Clock clock;
    private final Bucket preview;
    private final Bucket account;

    PublicInvitationRateLimiter(Clock clock, InvitationProperties properties) {
        this.clock = clock;
        this.preview = new Bucket(PREVIEW, properties.previewRateLimitPerMinute());
        this.account = new Bucket(ACCOUNT, properties.accountRateLimitPerMinute());
    }

    void acquirePreview() {
        preview.acquire(Instant.now(clock).getEpochSecond());
    }

    void acquireAccount() {
        account.acquire(Instant.now(clock).getEpochSecond());
    }

    /** Tests. */
    public void reset() {
        preview.reset();
        account.reset();
    }

    private static final class Bucket {

        private final String name;
        private final int limitPerMinute;
        private long windowStartSecond = Long.MIN_VALUE;
        private int count;

        Bucket(String name, int limitPerMinute) {
            this.name = name;
            this.limitPerMinute = limitPerMinute;
        }

        synchronized void acquire(long nowSecond) {
            long window = nowSecond - Math.floorMod(nowSecond, 60);
            if (window != windowStartSecond) {
                windowStartSecond = window;
                count = 0;
            }
            if (count >= limitPerMinute) {
                long retryAfter = window + 60 - nowSecond;
                log.atWarn()
                        .addKeyValue("event", "public_invitation_rate_limited")
                        .addKeyValue("bucket", name)
                        .addKeyValue("limitPerMinute", limitPerMinute)
                        .addKeyValue("retryAfterSeconds", retryAfter)
                        .log(
                                "public_invitation_rate_limited bucket={} limitPerMinute={} retryAfterSeconds={}",
                                name,
                                limitPerMinute,
                                retryAfter);
                throw new RateLimitedException(retryAfter, "Public invitation rate limit reached");
            }
            count++;
        }

        synchronized void reset() {
            windowStartSecond = Long.MIN_VALUE;
            count = 0;
        }
    }
}
