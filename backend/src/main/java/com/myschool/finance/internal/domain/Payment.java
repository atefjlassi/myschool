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

/**
 * What one family gives one establishment in one visit (F-105 AC-1, ADR-0019). Never edited, never deleted: only the
 * cancel columns change (AC-37). Personal data (payer, reason): never logged.
 */
@Entity
@Table(name = "payment")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Payment extends TenantAwareEntity {

    /** Where the money comes from (F-110, ADR-0030). */
    public enum Origin {
        /** Received by the school in MySchool, with a receipt. */
        RECEIVED,
        /** Paid ahead before MySchool: no receipt, never in the list of payments nor in the cash desk. */
        OPENING
    }

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name = "origin", nullable = false, updatable = false, length = 10)
    private Origin origin = Origin.RECEIVED;

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "family_id", nullable = false, updatable = false)
    private UUID familyId;

    /** Null once the guardian is removed (AC-6). */
    @Column(name = "payer_guardian_id", updatable = false)
    private UUID payerGuardianId;

    @Column(name = "payer_last_name_fr", updatable = false, length = 100)
    private String payerLastNameFr;

    @Column(name = "payer_first_name_fr", updatable = false, length = 100)
    private String payerFirstNameFr;

    @Column(name = "payer_last_name_ar", updatable = false, length = 100)
    private String payerLastNameAr;

    @Column(name = "payer_first_name_ar", updatable = false, length = 100)
    private String payerFirstNameAr;

    @Column(name = "payment_date", nullable = false, updatable = false)
    private LocalDate paymentDate;

    @Column(name = "total", nullable = false, updatable = false, precision = 12, scale = 3)
    private BigDecimal total;

    /** Read after the receipt number: same order as the numbers. */
    @Column(name = "recorded_at", nullable = false, updatable = false)
    private Instant recordedAt;

    /** The day in Tunisia: cash desk (AC-53), receipt year (AC-43). */
    @Column(name = "recorded_on", nullable = false, updatable = false)
    private LocalDate recordedOn;

    @Column(name = "recorded_by", nullable = false, updatable = false)
    private UUID recordedBy;

    @Column(name = "idempotency_key", nullable = false, updatable = false)
    private UUID idempotencyKey;

    @Column(name = "request_hash", nullable = false, updatable = false, length = 64)
    private String requestHash;

    /** One click in the payment table (F-106 AC-47): its author can undo it for a few minutes. */
    @Column(name = "one_click", nullable = false, updatable = false)
    private boolean oneClick;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancelled_on")
    private LocalDate cancelledOn;

    @Column(name = "cancelled_by")
    private UUID cancelledBy;

    /** Free text. Never logged. */
    @Column(name = "cancel_reason", length = 200)
    private String cancelReason;
}
