package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A cheque or a traite marked as taken to the bank, or its mark removed (F-106 AC-21, AC-23). Insert only; who =
 * created by.
 */
@Entity
@Table(name = "payment_means_deposit")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PaymentMeansDeposit extends TenantAwareEntity {

    @Column(name = "payment_means_id", nullable = false, updatable = false)
    private UUID paymentMeansId;

    /** Null = the mark was removed. */
    @Column(name = "deposited_on", updatable = false)
    private LocalDate depositedOn;

    @Column(name = "changed_at", nullable = false, updatable = false)
    private Instant changedAt;
}
