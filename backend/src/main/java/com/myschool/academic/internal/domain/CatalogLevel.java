package com.myschool.academic.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

/** Catalog level (global reference data, read-only). {@code sortOrder} is global across cycles. */
@Entity
@Immutable
@Table(name = "catalog_level")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogLevel {

    /** Whether sections must be offered with the level. */
    public enum SectionMode {
        NONE,
        REQUIRED
    }

    @Id
    @Column(name = "id")
    private UUID id;

    @Column(name = "cycle_id", nullable = false)
    private UUID cycleId;

    @Column(name = "code", nullable = false, length = 30)
    private String code;

    @Column(name = "label_fr", nullable = false, length = 120)
    private String labelFr;

    @Column(name = "label_ar", nullable = false, length = 120)
    private String labelAr;

    @Column(name = "short_code", nullable = false, length = 10)
    private String shortCode;

    @Enumerated(EnumType.STRING)
    @Column(name = "section_mode", nullable = false, length = 10)
    private SectionMode sectionMode;

    @Column(name = "sort_order", nullable = false)
    private Short sortOrder;

    @Column(name = "catalog_version", nullable = false)
    private Short catalogVersion;

    /** Release that retired this level; null while current. */
    @Column(name = "retired_in")
    private Short retiredIn;
}
