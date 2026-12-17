package com.myschool.academic.internal.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Immutable;

/** A catalog release (global reference data, read-only). */
@Entity
@Immutable
@Table(name = "catalog_release")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CatalogRelease {

    @Id
    @Column(name = "version")
    private Short version;

    @Column(name = "released_on", nullable = false)
    private LocalDate releasedOn;

    @Column(name = "description", nullable = false, length = 200)
    private String description;
}
