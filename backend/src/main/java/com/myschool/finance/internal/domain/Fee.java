package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One line of a fee plan: tuition, registration, a service, other (F-104 AC-1, AC-3). */
@Entity
@Table(name = "fee")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Fee extends TenantAwareEntity {

    @Column(name = "fee_plan_id", nullable = false, updatable = false)
    private UUID feePlanId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 12)
    private FeeKind kind;

    /** Set for {@code SERVICE} only. */
    @Column(name = "school_service_id")
    private UUID schoolServiceId;

    @Column(name = "name_fr", nullable = false, length = 100)
    private String nameFr;

    @Column(name = "name_ar", length = 100)
    private String nameAr;

    @Enumerated(EnumType.STRING)
    @Column(name = "rhythm", nullable = false, length = 5)
    private FeeRhythm rhythm;

    @Builder.Default
    @Column(name = "sibling_discount", nullable = false)
    private Boolean siblingDiscount = Boolean.FALSE;

    @Builder.Default
    @Column(name = "staff_discount", nullable = false)
    private Boolean staffDiscount = Boolean.FALSE;

    /** First month no longer charged (AC-11). */
    @Column(name = "stopped_from")
    private LocalDate stoppedFrom;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;
}
