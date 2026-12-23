package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Sibling or staff discount of a plan, from a month (F-104 AC-24, AC-27): a rate or an amount. */
@Entity
@Table(name = "discount_rule")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DiscountRule extends TenantAwareEntity {

    @Column(name = "fee_plan_id", nullable = false, updatable = false)
    private UUID feePlanId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, updatable = false, length = 10)
    private DiscountRuleType type;

    /** 2, 3, or 4 for the fourth child and more; null for staff. */
    @Column(name = "child_rank")
    private Short childRank;

    @Column(name = "rate", precision = 5, scale = 2)
    private BigDecimal rate;

    @Column(name = "amount", precision = 12, scale = 3)
    private BigDecimal amount;

    @Column(name = "from_month", nullable = false, updatable = false)
    private LocalDate fromMonth;

    /** The fees it lowers: they change with the set, from its month. Replace the list, never change it in place. */
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "fee_ids", nullable = false)
    private List<UUID> feeIds;
}
