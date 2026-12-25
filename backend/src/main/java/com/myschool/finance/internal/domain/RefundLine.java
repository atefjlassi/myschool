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

/** Which means the refunded money came from (F-105 AC-27). */
@Entity
@Table(name = "refund_line")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RefundLine extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "refund_id", nullable = false, updatable = false)
    private UUID refundId;

    @Column(name = "payment_means_id", nullable = false, updatable = false)
    private UUID paymentMeansId;

    @Column(name = "amount", nullable = false, updatable = false, precision = 12, scale = 3)
    private BigDecimal amount;
}
