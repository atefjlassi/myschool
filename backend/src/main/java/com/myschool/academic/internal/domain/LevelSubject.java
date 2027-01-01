package com.myschool.academic.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One subject in one offered level of one school year, with its coefficient (F-201, ADR-0031). */
@Entity
@Table(name = "level_subject")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LevelSubject extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "offered_level_id", nullable = false, updatable = false)
    private UUID offeredLevelId;

    @Column(name = "subject_id", nullable = false, updatable = false)
    private UUID subjectId;

    /** Counts in the average (AC-8). */
    @Column(name = "counted", nullable = false)
    private Boolean counted;

    /** Null when the subject does not count, or is still to complete. */
    @Column(name = "coefficient", precision = 4, scale = 2)
    private BigDecimal coefficient;

    /** Place on the report card. */
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;

    /** False once taken out of the level after a teacher had it (AC-11). */
    @Builder.Default
    @Column(name = "active", nullable = false)
    private Boolean active = Boolean.TRUE;
}
