package com.myschool.academic.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.LocalDate;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

/** A term of a published school calendar (global reference data, read-only). */
@Entity
@Immutable
@Table(name = "catalog_school_term")
@IdClass(CatalogSchoolTerm.Key.class)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogSchoolTerm {

    /** Composite primary key. */
    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private String schoolYearLabel;
        private Short ordinal;
    }

    @Id
    @Column(name = "school_year_label", length = 9)
    private String schoolYearLabel;

    @Id
    @Column(name = "ordinal")
    private Short ordinal;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;
}
