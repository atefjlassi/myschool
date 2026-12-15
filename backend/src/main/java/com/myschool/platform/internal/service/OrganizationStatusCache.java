package com.myschool.platform.internal.service;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationStatusChanged;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Organization status per id, 30 s TTL, max 10 000 (F-004 design 5.2). Evicted locally after a status
 * change commits; other instances converge within the TTL (accepted at Gate 2). Unknown ids are not
 * cached.
 */
@Component
public class OrganizationStatusCache {

    static final Duration TTL = Duration.ofSeconds(30);
    static final long MAX_ENTRIES = 10_000;

    private final Cache<UUID, OrganizationStatus> cache =
            Caffeine.newBuilder().expireAfterWrite(TTL).maximumSize(MAX_ENTRIES).build();

    Optional<OrganizationStatus> get(UUID organizationId, Function<UUID, Optional<OrganizationStatus>> loader) {
        OrganizationStatus cached = cache.getIfPresent(organizationId);
        if (cached != null) {
            return Optional.of(cached);
        }
        Optional<OrganizationStatus> loaded = loader.apply(organizationId);
        loaded.ifPresent(status -> cache.put(organizationId, status));
        return loaded;
    }

    @TransactionalEventListener
    void onStatusChanged(OrganizationStatusChanged event) {
        cache.invalidate(event.organizationId());
    }

    /** Tests and operational resets. */
    public void evictAll() {
        cache.invalidateAll();
    }
}
