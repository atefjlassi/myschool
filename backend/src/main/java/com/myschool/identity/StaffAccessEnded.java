package com.myschool.identity;

import com.myschool.shared.security.Role;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * A staff access of the current tenant was stopped, removed or replaced (F-111, ADR-0029 §6). Published inside the
 * changing transaction, while the person is locked: a plain {@code @EventListener} takes part in it, and its failure
 * cancels the change.
 *
 * @param establishmentId null = all the schools
 */
public record StaffAccessEnded(
        UUID userId, Role role, @Nullable UUID establishmentId) {}
