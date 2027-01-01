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

/** A usual subject of the Tunisian schools (global reference data, read-only; F-201, ADR-0031). */
@Entity
@Immutable
@Table(name = "catalog_subject")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogSubject {

    @Id
    @Column(name = "id")
    private UUID id;

    @Column(name = "code", nullable = false, length = 30)
    private String code;

    @Column(name = "label_fr", nullable = false, length = 80)
    private String labelFr;

    @Column(name = "label_ar", nullable = false, length = 80)
    private String labelAr;

    @Column(name = "catalog_version", nullable = false)
    private Short catalogVersion;

    @Column(name = "retired_in")
    private Short retiredIn;
}
