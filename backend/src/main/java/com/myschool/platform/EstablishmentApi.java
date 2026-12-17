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

    /** Every establishment of the tenant, oldest first. */
    List<EstablishmentSummary> findAll();

    boolean exists(UUID establishmentId);
}
