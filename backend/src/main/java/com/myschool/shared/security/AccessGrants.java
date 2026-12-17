package com.myschool.shared.security;

import java.util.Set;

/**
 * Principal exposing the caller's grants in the active tenant (ADR-0014). Implemented by identity's
 * current-user principal; anything else is treated as having no grant ({@link EstablishmentAccess}
 * fails closed).
 */
public interface AccessGrants {

    Set<AccessGrant> grants();
}
