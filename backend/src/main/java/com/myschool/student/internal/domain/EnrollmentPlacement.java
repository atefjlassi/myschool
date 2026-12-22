package com.myschool.student.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A level and, once chosen, a class during part of an enrollment (F-103 AC-8). */
@Entity
@Table(name = "enrollment_placement")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EnrollmentPlacement extends TenantAwareEntity {

    @Column(name = "enrollment_id", nullable = false, updatable = false)
    private UUID enrollmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "offered_level_id", nullable = false)
    private UUID offeredLevelId;

    /** Null: enrolled at the level, class not chosen yet. */
    @Column(name = "school_class_id")
    private UUID schoolClassId;

    @Column(name = "from_date", nullable = false)
    private LocalDate fromDate;

    /** Last day, inclusive; null for the current placement. */
    @Column(name = "to_date")
    private LocalDate toDate;
}
