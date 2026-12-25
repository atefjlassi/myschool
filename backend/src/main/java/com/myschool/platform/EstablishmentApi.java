package com.myschool.platform;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Public API of platform for establishments of the <strong>current tenant</strong> (tenant-filtered:
 * another organization's establishment is never found). Callers check the establishment scope
 * themselves ({@code @establishmentAccess}).
 */
public interface EstablishmentApi {

    Optional<EstablishmentSummary> findSummary(UUID establishmentId);

    /** Header of the documents of this establishment (F-105). Read at each call, not cached. */
    Optional<DocumentHeader> documentHeader(UUID establishmentId);

    /** Every establishment of the tenant, oldest first. */
    List<EstablishmentSummary> findAll();

    boolean exists(UUID establishmentId);

    /**
     * Locks the establishment row ({@code SELECT … FOR UPDATE}) until the end of the caller's transaction
     * (required), to serialise check-then-insert rules scoped to one establishment (e.g. no overlapping
     * academic years). False if it does not exist in the tenant.
     */
    boolean lock(UUID establishmentId);
}
