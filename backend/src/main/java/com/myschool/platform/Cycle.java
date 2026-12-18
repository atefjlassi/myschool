package com.myschool.platform;

/**
 * School cycles (fixed by law, not school-varying). Values of {@code establishment.cycles}; mirrored by
 * the academic catalog's {@code catalog_cycle.code} (CatalogSeedIT, ADR-0014).
 */
public enum Cycle {
    PRESCHOOL,
    PRIMARY,
    PREPARATORY,
    SECONDARY
}
