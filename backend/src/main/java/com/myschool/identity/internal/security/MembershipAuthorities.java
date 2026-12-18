package com.myschool.identity.internal.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.shared.security.AccessGrant;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;

/**
 * Active grants of a user in a tenant, cached 60 s (AC-9, F-002 design section 5.3). Empty sets are
 * cached too. A revoked membership loses access within 60 s even across instances; the future {@code
 * MembershipChanged} listener evicts immediately. {@code PLATFORM_ADMIN} is never cached (token).
 */
@RequiredArgsConstructor
public class MembershipAuthorities {

    static final Duration TTL = Duration.ofSeconds(60);
    static final long MAX_ENTRIES = 10_000;

    record Key(UUID userId, UUID tenantId) {}

    private final MembershipQueries membershipQueries;
    private final Cache<Key, Set<AccessGrant>> cache;

    public static Cache<Key, Set<AccessGrant>> newCache(Ticker ticker) {
        return Caffeine.newBuilder()
                .expireAfterWrite(TTL)
                .maximumSize(MAX_ENTRIES)
                .ticker(ticker)
                .build();
    }

    public Set<AccessGrant> load(UUID userId, UUID tenantId) {
        return cache.get(
                new Key(userId, tenantId), key -> Set.copyOf(membershipQueries.activeGrants(userId, tenantId)));
    }

    public void evict(UUID userId, UUID tenantId) {
        cache.invalidate(new Key(userId, tenantId));
    }

    public void evictAll() {
        cache.invalidateAll();
    }
}
