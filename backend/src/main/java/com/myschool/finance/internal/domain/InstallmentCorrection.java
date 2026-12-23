package com.myschool.finance.internal.domain;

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

/** An amount typed by OWNER or DIRECTOR (F-104 AC-40). Insert only; who and when are the audit columns. */
@Entity
@Table(name = "installment_correction")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class InstallmentCorrection extends TenantAwareEntity {

    @Column(name = "installment_id", nullable = false, updatable = false)
    private UUID installmentId;

    @Column(name = "amount_before", nullable = false, updatable = false, precision = 12, scale = 3)
    private BigDecimal amountBefore;

    @Column(name = "amount_after", nullable = false, updatable = false, precision = 12, scale = 3)
    private BigDecimal amountAfter;

    /** Free text: never logged. */
    @Column(name = "reason", nullable = false, updatable = false, length = 200)
    private String reason;
}
