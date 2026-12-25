package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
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

/** Something OWNER or DIRECTOR has to decide (F-104 AC-30, rule 4): a discount whose reason is gone, or amounts
 * already due. */
@Entity
@Table(name = "fee_review")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FeeReview extends TenantAwareEntity {

    /** Why it is in the list. */
    public enum Type {
        SIBLING_LEFT,
        FAMILY_CHANGED,
        /** Marked by a user who may not lower the amounts of this establishment. */
        STAFF_MARK_ADDED,
        STAFF_MARK_REMOVED,
        DUE_AFTER_DEPARTURE,
        DUE_AFTER_SUBSCRIPTION_END,
        DUE_AFTER_LEVEL_CHANGE,
        /** F-105 AC-31: later installments already paid or covered. */
        PAID_AFTER_DEPARTURE,
        PAID_AFTER_SUBSCRIPTION_END,
        PAID_AFTER_LEVEL_CHANGE;

        /** About amounts already due or already paid, not about a discount. */
        public boolean amounts() {
            return name().startsWith("DUE_AFTER_") || name().startsWith("PAID_AFTER_");
        }

        /** The level whose price applies if it is decided so is kept with it. */
        public boolean newLevel() {
            return this == DUE_AFTER_LEVEL_CHANGE || this == PAID_AFTER_LEVEL_CHANGE;
        }

        public boolean departure() {
            return this == DUE_AFTER_DEPARTURE || this == PAID_AFTER_DEPARTURE;
        }
    }

    public enum Status {
        OPEN,
        /** Decided: nothing changes. Can be reopened. */
        KEPT,
        /** Decided: applied. Final. */
        ENDED
    }

    @Column(name = "student_id", nullable = false, updatable = false)
    private UUID studentId;

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, updatable = false, length = 30)
    private Type type;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 10)
    private Status status;

    @Column(name = "student_discount_id", updatable = false)
    private UUID studentDiscountId;

    /** Replace the list, never change it in place. */
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "installment_ids", nullable = false)
    private List<UUID> installmentIds;

    @Column(name = "offered_level_id", updatable = false)
    private UUID offeredLevelId;

    @Column(name = "event_date", updatable = false)
    private LocalDate eventDate;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "decided_by")
    private UUID decidedBy;
}
