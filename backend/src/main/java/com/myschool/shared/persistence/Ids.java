package com.myschool.shared.persistence;

import java.security.SecureRandom;
import java.time.Clock;
import java.util.UUID;

/** Identifiers generated in Java (F-102 design 13: extracted from {@code AuditLog}). */
public final class Ids {

    private static final SecureRandom RANDOM = new SecureRandom();

    private Ids() {}

    /** RFC 9562 UUIDv7: 48-bit Unix milliseconds, version 7, variant 2, random rest. */
    public static UUID uuidV7(Clock clock) {
        long millis = clock.millis();
        long msb = (millis << 16) | 0x7000L | (RANDOM.nextInt() & 0x0FFFL);
        long lsb = (RANDOM.nextLong() & 0x3FFFFFFFFFFFFFFFL) | 0x8000000000000000L;
        return new UUID(msb, lsb);
    }

    /** {@link #uuidV7(Clock)} with the system UTC clock. */
    public static UUID uuidV7() {
        return uuidV7(Clock.systemUTC());
    }
}
