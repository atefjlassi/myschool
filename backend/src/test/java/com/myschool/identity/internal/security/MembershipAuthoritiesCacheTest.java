package com.myschool.identity.internal.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.github.benmanes.caffeine.cache.Ticker;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** AC-9: authorities cache, key (userId, tenantId), TTL 60 s, empty sets cached. */
class MembershipAuthoritiesCacheTest {

    private static final UUID USER = UUID.randomUUID();
    private static final UUID TENANT_A = UUID.randomUUID();
    private static final UUID TENANT_B = UUID.randomUUID();

    private final FakeTicker ticker = new FakeTicker();
    private final MembershipQueries queries = mock(MembershipQueries.class);
    private MembershipAuthorities authorities;

    @BeforeEach
    void setUp() {
        authorities = new MembershipAuthorities(queries, MembershipAuthorities.newCache(ticker));
    }

    // AC-9
    @Test
    void load_sameKeyTwice_queriesOnce() {
        given(queries.activeGrants(USER, TENANT_A)).willReturn(Set.of(new AccessGrant(Role.OWNER, null)));

        Set<AccessGrant> first = authorities.load(USER, TENANT_A);
        Set<AccessGrant> second = authorities.load(USER, TENANT_A);

        assertThat(first).containsExactly(new AccessGrant(Role.OWNER, null));
        assertThat(second).isEqualTo(first);
        verify(queries, times(1)).activeGrants(USER, TENANT_A);
    }

    // AC-9: key is (userId, tenantId)
    @Test
    void load_otherTenant_queriesSeparately() {
        given(queries.activeGrants(USER, TENANT_A)).willReturn(Set.of(new AccessGrant(Role.TEACHER, null)));
        given(queries.activeGrants(USER, TENANT_B)).willReturn(Set.of());

        assertThat(authorities.load(USER, TENANT_A)).hasSize(1);
        assertThat(authorities.load(USER, TENANT_B)).isEmpty();

        verify(queries).activeGrants(USER, TENANT_A);
        verify(queries).activeGrants(USER, TENANT_B);
    }

    // AC-9: no membership is cached too (no DB hit per request for a forbidden tenant)
    @Test
    void load_noMembership_cachesEmptySet() {
        given(queries.activeGrants(USER, TENANT_A)).willReturn(Set.of());

        authorities.load(USER, TENANT_A);
        authorities.load(USER, TENANT_A);

        verify(queries, times(1)).activeGrants(USER, TENANT_A);
    }

    // AC-9: a revoked membership loses access within 60 s
    @Test
    void load_after60Seconds_reloads() {
        given(queries.activeGrants(USER, TENANT_A))
                .willReturn(Set.of(new AccessGrant(Role.OWNER, null)))
                .willReturn(Set.of());

        assertThat(authorities.load(USER, TENANT_A)).isNotEmpty();
        ticker.advance(Duration.ofSeconds(59));
        assertThat(authorities.load(USER, TENANT_A)).isNotEmpty();
        ticker.advance(Duration.ofSeconds(2));
        assertThat(authorities.load(USER, TENANT_A)).isEmpty();

        verify(queries, times(2)).activeGrants(USER, TENANT_A);
    }

    // AC-9: eviction hook for the future MembershipChanged listener
    @Test
    void evict_cachedKey_reloadsOnNextCall() {
        given(queries.activeGrants(USER, TENANT_A)).willReturn(Set.of(new AccessGrant(Role.OWNER, null)));

        authorities.load(USER, TENANT_A);
        authorities.evict(USER, TENANT_A);
        authorities.load(USER, TENANT_A);

        verify(queries, times(2)).activeGrants(USER, TENANT_A);
    }

    @Test
    void ttl_value_is60Seconds() {
        assertThat(MembershipAuthorities.TTL).isEqualTo(Duration.ofSeconds(60));
        assertThat(MembershipAuthorities.MAX_ENTRIES).isEqualTo(10_000);
    }

    private static final class FakeTicker implements Ticker {

        private final AtomicLong nanos = new AtomicLong();

        @Override
        public long read() {
            return nanos.get();
        }

        void advance(Duration duration) {
            nanos.addAndGet(duration.toNanos());
        }
    }
}
