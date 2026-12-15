package com.myschool.platform;

import java.time.Instant;
import java.util.UUID;

/**
 * Published by platform after a status transition commits ({@code @TransactionalEventListener
 * AFTER_COMMIT}); evicts the status cache. Future: communication notifies the owner.
 */
public record OrganizationStatusChanged(
        UUID organizationId, OrganizationStatus from, OrganizationStatus to, Instant changedAt) {}
