package com.myschool.academic.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

/** A section offered at a catalog level (global reference data, read-only). */
@Entity
@Immutable
@Table(name = "catalog_level_section")
@IdClass(CatalogLevelSection.Key.class)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogLevelSection {

    /** Composite primary key. */
    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private UUID levelId;
        private UUID sectionId;
    }

    @Id
    @Column(name = "level_id")
    private UUID levelId;

    @Id
    @Column(name = "section_id")
    private UUID sectionId;

    @Column(name = "sort_order", nullable = false)
    private Short sortOrder;
}
