package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Prices of an establishment for a school year (F-104 AC-1). Its version covers its fees and rules. */
@Entity
@Table(name = "fee_plan")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FeePlan extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 10)
    private FeePlanStatus status;

    /** First day of the first month charged (AC-5). */
    @Column(name = "billing_start_month", nullable = false)
    private LocalDate billingStartMonth;

    /** Day of the month for monthly fees, 1 to 28. */
    @Column(name = "due_day", nullable = false)
    private Short dueDay;

    @Column(name = "activated_at")
    private Instant activatedAt;

    @Column(name = "activated_by")
    private UUID activatedBy;
}
