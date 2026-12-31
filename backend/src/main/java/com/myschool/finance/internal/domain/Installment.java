package com.myschool.finance.internal.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * One amount to pay: student × fee × period (F-104, ADR-0017). A value, not an entity: activation writes tens of
 * thousands of them, through {@link InstallmentStore}.
 *
 * @param id null before the first save
 */
public record Installment(
        @Nullable UUID id,
        long version,
        UUID studentId,
        UUID establishmentId,
        UUID academicYearId,
        UUID feeId,
        UUID offeredLevelId,
        String periodKey,
        LocalDate startDate,
        LocalDate endDate,
        LocalDate dueDate,
        BigDecimal listAmount,
        @Nullable DiscountType discountType,
        @Nullable BigDecimal discountRate,
        BigDecimal discountAmount,
        BigDecimal amount,
        boolean corrected,
        @Nullable CancelReason cancelReason) {

    /** Why an amount is lower than the list price. */
    public enum DiscountType {
        SIBLING,
        STAFF,
        INDIVIDUAL
    }

    public enum CancelReason {
        /** Archived or moved. */
        DEPARTURE,
        FIRST_MONTH,
        /** The fee is not for the new level, or has no price there. */
        NO_PRICE,
        FEE_STOPPED,
        SUBSCRIPTION_ENDED,
        REVIEW,
        /** Of an opening balance only (F-110): never read here. */
        OPENING_REMOVED
    }

    public boolean active() {
        return cancelReason == null;
    }

    public Installment cancelled(CancelReason reason) {
        return new Installment(
                id,
                version,
                studentId,
                establishmentId,
                academicYearId,
                feeId,
                offeredLevelId,
                periodKey,
                startDate,
                endDate,
                dueDate,
                listAmount,
                discountType,
                discountRate,
                discountAmount,
                amount,
                corrected,
                reason);
    }

    /** Same row (id, version, due date), another level or price. */
    public Installment repriced(Installment quote) {
        return new Installment(
                id,
                version,
                studentId,
                establishmentId,
                academicYearId,
                feeId,
                quote.offeredLevelId(),
                periodKey,
                startDate,
                endDate,
                dueDate,
                quote.listAmount(),
                quote.discountType(),
                quote.discountRate(),
                quote.discountAmount(),
                quote.amount(),
                false,
                null);
    }

    /** AC-40: the price and the discount stay visible. */
    public Installment correctedTo(BigDecimal typed) {
        return new Installment(
                id,
                version,
                studentId,
                establishmentId,
                academicYearId,
                feeId,
                offeredLevelId,
                periodKey,
                startDate,
                endDate,
                dueDate,
                listAmount,
                discountType,
                discountRate,
                discountAmount,
                typed,
                true,
                cancelReason);
    }

    public boolean samePrice(Installment other) {
        return offeredLevelId.equals(other.offeredLevelId())
                && listAmount.compareTo(other.listAmount()) == 0
                && discountAmount.compareTo(other.discountAmount()) == 0
                && discountType == other.discountType()
                && amount.compareTo(other.amount()) == 0;
    }
}
