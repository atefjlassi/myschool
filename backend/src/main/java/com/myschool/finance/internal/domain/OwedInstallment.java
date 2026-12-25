package com.myschool.finance.internal.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * An installment not cancelled, with the name and the order of its fee in the plan (F-105). A service keeps its own
 * name.
 */
public record OwedInstallment(
        UUID id,
        UUID studentId,
        UUID academicYearId,
        UUID feeId,
        FeeKind kind,
        int feeOrder,
        String feeNameFr,
        @Nullable String feeNameAr,
        String periodKey,
        LocalDate startDate,
        LocalDate dueDate,
        BigDecimal amount) {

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
