package com.myschool.identity;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * Staff members of the <strong>current tenant</strong> by user id (F-102 design 1, AC-33 Historique:
 * "who", resolved at display time). Only users that have or had a membership row in the current tenant
 * (any status) are described, so it cannot resolve an arbitrary account; an unknown id has no entry (the
 * UI shows a former staff member).
 */
public interface StaffDirectory {

    /** Display name and current staff roles of each known user among {@code userIds}. */
    Map<UUID, StaffMember> describe(Collection<UUID> userIds);
}
