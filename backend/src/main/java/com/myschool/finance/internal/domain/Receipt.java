package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.ColumnTransformer;

/**
 * The paper given for one payment: a frozen copy with its number (F-105 AC-41..AC-48, ADR-0019). Holds names of the
 * payer and of minors: never logged.
 */
@Entity
@Table(name = "receipt")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Receipt extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "payment_id", nullable = false, updatable = false)
    private UUID paymentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "year_label", nullable = false, updatable = false, length = 9)
    private String yearLabel;

    @Column(name = "number", nullable = false, updatable = false)
    private Integer number;

    /** JSON of {@code ReceiptContent}. Never changes. */
    @ColumnTransformer(write = "?::jsonb")
    @Column(name = "content", nullable = false, updatable = false, columnDefinition = "jsonb")
    private String content;

    @Column(name = "content_version", nullable = false, updatable = false)
    private Short contentVersion;

    /** Names missing in {@code content} and found later (AC-52). */
    @ColumnTransformer(write = "?::jsonb")
    @Column(name = "added_names", columnDefinition = "jsonb")
    private String addedNames;

    /** Null = the next PDF is the original (AC-49). */
    @Column(name = "first_opened_at")
    private Instant firstOpenedAt;

    @Column(name = "first_opened_by")
    private UUID firstOpenedBy;
}
