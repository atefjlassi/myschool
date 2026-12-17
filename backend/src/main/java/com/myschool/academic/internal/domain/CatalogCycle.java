package com.myschool.academic.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

/** Catalog cycle (global reference data, read-only; F-101 design 2). {@code code} = platform Cycle. */
@Entity
@Immutable
@Table(name = "catalog_cycle")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogCycle {

    @Id
    @Column(name = "id")
    private UUID id;

    @Column(name = "code", nullable = false, length = 20)
    private String code;

    @Column(name = "label_fr", nullable = false, length = 120)
    private String labelFr;

    @Column(name = "label_ar", nullable = false, length = 120)
    private String labelAr;

    @Column(name = "sort_order", nullable = false)
    private Short sortOrder;

    @Column(name = "catalog_version", nullable = false)
    private Short catalogVersion;
}
