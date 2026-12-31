package com.myschool.finance.internal.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * An installment not cancelled, with the name and the order of its fee in the plan (F-105). A service keeps its own
 * name.
 *
 * @param feeId null for an opening balance (F-110)
 * @param kind null for an opening balance
 */
public record OwedInstallment(
        UUID id,
        UUID studentId,
        UUID academicYearId,
        @Nullable UUID feeId,
        @Nullable FeeKind kind,
        int feeOrder,
        String feeNameFr,
        @Nullable String feeNameAr,
        String periodKey,
        LocalDate startDate,
        LocalDate dueDate,
        BigDecimal amount) {

    /** A debt from before the first month billed (F-110). */
    public boolean opening() {
        return OpeningBalances.PERIOD.equals(periodKey);
    }

    public OwedInstallment withAmount(BigDecimal other) {
        return new OwedInstallment(
                id,
                studentId,
                academicYearId,
                feeId,
                kind,
                feeOrder,
                feeNameFr,
                feeNameAr,
                periodKey,
                startDate,
                dueDate,
                other);
    }
}
