package com.myschool.identity;

import java.util.UUID;

/**
 * A user's memberships in a tenant changed (F-004: invitation accepted). Published inside the
 * changing transaction; listeners use {@code @TransactionalEventListener} (after commit). identity
 * evicts its cached authorities for {@code (userId, tenantId)}.
 */
public record MembershipChanged(UUID tenantId, UUID userId) {}
