package com.myschool.finance.internal.domain;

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

/** The fees of a student in a school year: since when, sibling rank, until when (F-104 design, Tables). */
@Entity
@Table(name = "student_fee_file")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class StudentFeeFile extends TenantAwareEntity {

    @Column(name = "student_id", nullable = false, updatable = false)
    private UUID studentId;

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "fee_plan_id", nullable = false, updatable = false)
    private UUID feePlanId;

    /** Periods that end before it are not charged. */
    @Column(name = "charged_from", nullable = false)
    private LocalDate chargedFrom;

    /** Fixed when the fees are created (AC-26). */
    @Column(name = "sibling_rank", nullable = false, updatable = false)
    private Short siblingRank;

    /** Null = running. */
    @Column(name = "ended_on")
    private LocalDate endedOn;
}
