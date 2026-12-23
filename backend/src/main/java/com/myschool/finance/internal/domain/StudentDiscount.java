package com.myschool.finance.internal.domain;

import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Why a student pays less, from a month to a month (F-104 AC-24..AC-30). The value of SIBLING and STAFF is in the
 * rules of the plan. */
@Entity
@Table(name = "student_discount")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class StudentDiscount extends TenantAwareEntity {

    @Column(name = "student_fee_file_id", nullable = false, updatable = false)
    private UUID studentFeeFileId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, updatable = false, length = 10)
    private DiscountType type;

    /** {@code INDIVIDUAL} only, like the value and the reason. */
    @Column(name = "fee_id", updatable = false)
    private UUID feeId;

    @Column(name = "rate", updatable = false, precision = 5, scale = 2)
    private BigDecimal rate;

    @Column(name = "amount", updatable = false, precision = 12, scale = 3)
    private BigDecimal amount;

    @Column(name = "from_month", nullable = false, updatable = false)
    private LocalDate fromMonth;

    /** Last month; null = no end; before {@code fromMonth} = never applied. */
    @Column(name = "to_month")
    private LocalDate toMonth;

    /** Free text: never logged. */
    @Column(name = "reason", updatable = false, length = 200)
    private String reason;

    public boolean covers(LocalDate month) {
        return !fromMonth.isAfter(month) && (toMonth == null || !toMonth.isBefore(month));
    }

    /** Ended before its first month. */
    public boolean neverApplied() {
        return toMonth != null && toMonth.isBefore(fromMonth);
    }

    /** The same one with another last month, not saved. */
    public StudentDiscount endingIn(LocalDate month) {
        return builder()
                .studentFeeFileId(studentFeeFileId)
                .academicYearId(academicYearId)
                .type(type)
                .feeId(feeId)
                .rate(rate)
                .amount(amount)
                .fromMonth(fromMonth)
                .toMonth(month)
                .reason(reason)
                .build();
    }
}
