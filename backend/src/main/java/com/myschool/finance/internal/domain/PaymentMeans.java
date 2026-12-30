package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One part of a payment: cash, one cheque, one traite, one transfer (F-105 AC-3..AC-5). Never logged. */
@Entity
@Table(name = "payment_means")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PaymentMeans extends TenantAwareEntity {

    /** {@code BILL_OF_EXCHANGE} = traite. */
    public enum Method {
        CASH,
        CHEQUE,
        BILL_OF_EXCHANGE,
        TRANSFER;

        /** A cheque or a traite: covered first, paid once cleared. */
        public boolean hasStatus() {
            return this == CHEQUE || this == BILL_OF_EXCHANGE;
        }
    }

    /** Of a cheque or a traite (AC-18). */
    public enum Status {
        RECEIVED,
        CLEARED,
        REJECTED,
        RETURNED
    }

    /** Business rule 4. */
    public enum RejectionReason {
        NOT_ENOUGH_MONEY,
        ACCOUNT_CLOSED,
        PAYMENT_STOPPED,
        FORM_OR_SIGNATURE,
        OVER_LIMIT,
        OTHER
    }

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "payment_id", nullable = false, updatable = false)
    private UUID paymentId;

    /** Order in the request, from 1. */
    @Column(name = "line_no", nullable = false, updatable = false)
    private Short lineNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "method", nullable = false, updatable = false, length = 20)
    private Method method;

    @Column(name = "amount", nullable = false, updatable = false, precision = 12, scale = 3)
    private BigDecimal amount;

    @Column(name = "bank", updatable = false, length = 100)
    private String bank;

    /** Of the cheque or traite, or reference of the transfer. */
    @Column(name = "number", updatable = false, length = 50)
    private String number;

    @Column(name = "means_date", updatable = false)
    private LocalDate meansDate;

    /** Holder of the cheque or signer of the traite. */
    @Column(name = "holder_name", updatable = false, length = 200)
    private String holderName;

    /** Null for cash and transfers. */
    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 10)
    private Status status;

    /** Day typed for the last change; null while received. */
    @Column(name = "status_date")
    private LocalDate statusDate;

    @Column(name = "status_changed_at")
    private Instant statusChangedAt;

    /** Day it was taken to the bank (F-106): a date, not a status. Null = still at the school. */
    @Column(name = "deposited_on")
    private LocalDate depositedOn;

    @Enumerated(EnumType.STRING)
    @Column(name = "rejection_reason", length = 20)
    private RejectionReason rejectionReason;

    /** Free text. Never logged. */
    @Column(name = "return_reason", length = 200)
    private String returnReason;
}
