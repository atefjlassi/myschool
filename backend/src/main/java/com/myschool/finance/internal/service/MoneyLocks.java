package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.student.StudentApi;
import java.util.Collection;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * The locks of a money action on installments (F-105 design, "Locks and concurrency"): students by id, plans by id
 * (shared: a price change waits), installments by id. The caller holds the money of the family, takes the means after,
 * and reads again.
 */
@Component
@RequiredArgsConstructor
class MoneyLocks {

    private final StudentApi studentApi;
    private final StudentFeeEngine engine;
    private final InstallmentStore installments;

    void installments(UUID establishmentId, Collection<AccountRow> rows) {
        if (rows.isEmpty()) {
            return;
        }
        rows.stream()
                .map(row -> row.installment().studentId())
                .distinct()
                .sorted()
                .forEach(studentApi::lockStudentForUpdate);
        engine.lockPlans(
                establishmentId, rows.stream().map(row -> row.year().id()).toList());
        installments.lock(rows.stream().map(AccountRow::id).toList());
    }
}
