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

/**
 * A catalog level (with its section, if any) offered in an academic year: a tenant-owned copy with
 * editable labels and short code (F-101 design 3.5, AC-5). {@code catalogLevelId} is the templateRef.
 */
@Entity
@Table(name = "offered_level")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OfferedLevel extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "catalog_level_id", nullable = false, updatable = false)
    private UUID catalogLevelId;

    @Column(name = "catalog_section_id", updatable = false)
    private UUID catalogSectionId;

    @Column(name = "catalog_version", nullable = false)
    private Short catalogVersion;

    @Column(name = "label_fr", nullable = false, length = 160)
    private String labelFr;

    @Column(name = "label_ar", nullable = false, length = 160)
    private String labelAr;

    @Column(name = "short_code", nullable = false, length = 10)
    private String shortCode;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;

    @Builder.Default
    @Column(name = "active", nullable = false)
    private Boolean active = Boolean.TRUE;
}
