package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Price of a fee for a level, from a month (F-104 AC-2, AC-10). Past prices stay. */
@Entity
@Table(name = "fee_price")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FeePrice extends TenantAwareEntity {

    @Column(name = "fee_id", nullable = false, updatable = false)
    private UUID feeId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "offered_level_id", nullable = false, updatable = false)
    private UUID offeredLevelId;

    @Column(name = "amount", nullable = false, precision = 12, scale = 3)
    private BigDecimal amount;

    @Column(name = "from_month", nullable = false)
    private LocalDate fromMonth;
}
