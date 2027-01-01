package com.myschool.academic.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

/** A usual subject at a level and section (global reference data, read-only; F-201 AC-2, AC-9). */
@Entity
@Immutable
@Table(name = "catalog_level_subject")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogLevelSubject {

    @Id
    @Column(name = "id")
    private UUID id;

    @Column(name = "level_id", nullable = false)
    private UUID levelId;

    @Column(name = "section_id")
    private UUID sectionId;

    @Column(name = "subject_id", nullable = false)
    private UUID subjectId;

    /** Null = not checked: the school types it. */
    @Column(name = "coefficient", precision = 4, scale = 2)
    private BigDecimal coefficient;

    @Column(name = "sort_order", nullable = false)
    private Short sortOrder;

    @Column(name = "catalog_version", nullable = false)
    private Short catalogVersion;
}
