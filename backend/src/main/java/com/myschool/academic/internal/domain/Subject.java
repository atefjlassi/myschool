package com.myschool.academic.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A subject of a school, for all its levels and school years (F-201 AC-5, AC-6, ADR-0031). */
@Entity
@Table(name = "subject")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Subject extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    /** The usual subject it was copied from; null when the school created it. */
    @Column(name = "catalog_subject_id")
    private UUID catalogSubjectId;

    @Column(name = "name_fr", nullable = false, length = 80)
    private String nameFr;

    @Column(name = "name_ar", nullable = false, length = 80)
    private String nameAr;

    /** Comparison form ({@code TextFolding.fold}), unique in the school. */
    @Column(name = "name_fr_key", nullable = false, length = 160)
    private String nameFrKey;

    @Column(name = "name_ar_key", nullable = false, length = 160)
    private String nameArKey;
}
