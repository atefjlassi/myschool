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

/** Catalog section (global reference data, read-only), e.g. Mathématiques. */
@Entity
@Immutable
@Table(name = "catalog_section")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogSection {

    @Id
    @Column(name = "id")
    private UUID id;

    @Column(name = "code", nullable = false, length = 30)
    private String code;

    @Column(name = "label_fr", nullable = false, length = 120)
    private String labelFr;

    @Column(name = "label_ar", nullable = false, length = 120)
    private String labelAr;

    @Column(name = "short_code", nullable = false, length = 10)
    private String shortCode;

    @Column(name = "catalog_version", nullable = false)
    private Short catalogVersion;
}
