package com.myschool.identity.internal.security;

import com.myschool.identity.MembershipChanged;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/** Evicts cached authorities of {@code (userId, tenantId)} after a membership change commits (F-002 5.3). */
@Component
@RequiredArgsConstructor
class MembershipChangedListener {

    private final MembershipAuthorities membershipAuthorities;

    @TransactionalEventListener
    void onMembershipChanged(MembershipChanged event) {
        membershipAuthorities.evict(event.userId(), event.tenantId());
    }
}
