package com.myschool.shared.audit;

import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Filters of the platform audit page (AC-21). {@code organizationId} matches {@code tenant_id} and
 * events targeting the organization; {@code from} inclusive, {@code to} exclusive.
 */
public record AuditFilter(
        @Nullable UUID organizationId,
        @Nullable String action,
        @Nullable Instant from,
        @Nullable Instant to) {}
