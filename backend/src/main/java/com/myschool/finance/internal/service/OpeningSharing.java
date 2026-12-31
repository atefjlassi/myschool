package com.myschool.finance.internal.service;

import com.myschool.api.model.OpeningBalanceMonth;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * What money paid ahead pays (F-110 AC-10). Pure: the preview and the save call it on the same data, so they cannot
 * differ.
 */
final class OpeningSharing {

    private OpeningSharing() {}

    /**
     * The open installments of one student, oldest due first, until the amount is used.
     *
     * @param rows of this student, in every school year; an opening balance is never paid by the other kind
     */
    static List<Line> share(List<AccountRow> rows, BigDecimal amount) {
        return SharingPlanner.propose(
                rows.stream()
                        .filter(row -> !row.installment().opening())
                        .sorted(AccountRow.OLDEST_FIRST)
                        .toList(),
                amount);
    }

    /** The rows once these amounts are added (or taken away, below zero). */
    static List<AccountRow> with(List<AccountRow> rows, List<Line> lines) {
        Map<UUID, AccountRow> after = new HashMap<>();
        rows.forEach(row -> after.put(row.id(), row));
        lines.forEach(line ->
                after.computeIfPresent(line.installmentId(), (id, row) -> row.plus(Method.CASH, true, line.amount())));
        return new ArrayList<>(after.values());
    }

    /**
     * By month, oldest first.
     *
     * @param after the rows with these lines on them
     */
    static List<OpeningBalanceMonth> months(List<AccountRow> after, List<Line> lines) {
        Map<UUID, String> months = new HashMap<>();
        Map<String, BigDecimal> left = new HashMap<>();
        for (AccountRow row : after) {
            String month = MonthSums.monthOf(row);
            months.put(row.id(), month);
            left.merge(month, row.left(), BigDecimal::add);
        }
        TreeMap<String, BigDecimal> paid = new TreeMap<>();
        for (Line line : lines) {
            String month = months.get(line.installmentId());
            // the credit of this money can pay a brother or a sister: not one of these months
            if (month != null) {
                paid.merge(month, line.amount(), BigDecimal::add);
            }
        }
        return paid.entrySet().stream()
                .map(item -> new OpeningBalanceMonth()
                        .month(item.getKey())
                        .amount(FeePlanViews.money(item.getValue()))
                        .settled(left.get(item.getKey()).signum() == 0))
                .toList();
    }
}
