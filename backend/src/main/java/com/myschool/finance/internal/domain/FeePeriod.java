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

/** A month billed, a term, or the only period of a fee charged once (F-104 design, Periods). */
@Entity
@Table(name = "fee_period")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FeePeriod extends TenantAwareEntity {

    @Column(name = "fee_id", nullable = false, updatable = false)
    private UUID feeId;

    /** {@code 2026-09}, {@code T1} or {@code ONCE}. */
    @Column(name = "period_key", nullable = false, updatable = false, length = 7)
    private String periodKey;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;

    /** Null: due on arrival. */
    @Column(name = "due_date")
    private LocalDate dueDate;
}
