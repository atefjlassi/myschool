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

/** One change of the status of a cheque or a traite (F-105 AC-18..AC-22). Insert only; who = created by. */
@Entity
@Table(name = "payment_means_status")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PaymentMeansStatusChange extends TenantAwareEntity {

    @Column(name = "payment_means_id", nullable = false, updatable = false)
    private UUID paymentMeansId;

    @Enumerated(EnumType.STRING)
    @Column(name = "from_status", nullable = false, updatable = false, length = 10)
    private PaymentMeans.Status fromStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "to_status", nullable = false, updatable = false, length = 10)
    private PaymentMeans.Status toStatus;

    @Column(name = "effective_date", nullable = false, updatable = false)
    private LocalDate effectiveDate;

    /** The lines it stopped have the same {@code released_at}. */
    @Column(name = "changed_at", nullable = false, updatable = false)
    private Instant changedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "rejection_reason", updatable = false, length = 20)
    private PaymentMeans.RejectionReason rejectionReason;

    /** Free text. Never logged. */
    @Column(name = "return_reason", updatable = false, length = 200)
    private String returnReason;
}
