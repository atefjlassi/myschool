package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Checks the sharing typed by a user against what is left now, with the locks of a money action (F-105). */
@Component
@RequiredArgsConstructor
class SharingChecks {

    private final FamilyAccounts accounts;
    private final InstallmentStore installments;
    private final MoneyLocks locks;

    /**
     * A line of the request, in its order.
     *
     * @param left what the user saw; null = not checked (proposal)
     */
    record Typed(
            UUID installmentId, BigDecimal amount, @Nullable BigDecimal left) {}

    /** A family read under the locks, and the lines in the order of the proposal. */
    record Locked(Account account, List<Line> lines) {}

    /** One line per installment, above 0.000, not more than the money (AC-8). Reads nothing. */
    static void checkShape(List<Typed> sharing, BigDecimal total) {
        List<FieldError> errors = new ArrayList<>();
        Set<UUID> seen = new HashSet<>();
        for (int i = 0; i < sharing.size(); i++) {
            Typed line = sharing.get(i);
            if (!seen.add(line.installmentId())) {
                errors.add(new FieldError(field(i) + ".installmentId", ProblemCodes.VALIDATION_INVALID));
            }
            if (line.amount().signum() <= 0) {
                errors.add(new FieldError(field(i) + ".amount", ProblemCodes.VALIDATION_INVALID));
            }
        }
        if (errors.isEmpty() && FamilyMoney.sum(sharing.stream(), Typed::amount).compareTo(total) > 0) {
            errors.add(new FieldError("sharing", ProblemCodes.PAYMENT_SHARING_MISMATCH));
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    /**
     * The lines on this account, oldest first. {@code 400} for an installment of another establishment (AC-1), {@code
     * 409 resource.conflict} when one is gone or its {@code left} changed (AC-15), {@code 409
     * payment.exceedsInstallment} (AC-8).
     */
    List<Line> resolve(Account account, List<Typed> sharing) {
        Map<UUID, AccountRow> rows = account.money().byId();
        Set<UUID> unknown = sharing.stream()
                .map(Typed::installmentId)
                .filter(id -> !rows.containsKey(id))
                .collect(Collectors.toSet());
        if (!unknown.isEmpty()) {
            Set<UUID> elsewhere = installments.elsewhere(account.establishmentId(), unknown);
            List<FieldError> errors = new ArrayList<>();
            for (int i = 0; i < sharing.size(); i++) {
                if (elsewhere.contains(sharing.get(i).installmentId())) {
                    errors.add(new FieldError(field(i) + ".installmentId", ProblemCodes.PAYMENT_OTHER_ESTABLISHMENT));
                }
            }
            if (!errors.isEmpty()) {
                throw new FieldValidationException(errors);
            }
            // cancelled, deleted, or the student moved to another family since it was read
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        List<FieldError> exceeding = new ArrayList<>();
        for (int i = 0; i < sharing.size(); i++) {
            Typed line = sharing.get(i);
            BigDecimal left = rows.get(line.installmentId()).left();
            if (line.left() != null && line.left().compareTo(left) != 0) {
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
            if (line.amount().compareTo(left) > 0) {
                exceeding.add(new FieldError(field(i), ProblemCodes.PAYMENT_EXCEEDS_INSTALLMENT));
            }
        }
        if (!exceeding.isEmpty()) {
            throw ApiProblemException.conflict(ProblemCodes.PAYMENT_EXCEEDS_INSTALLMENT, exceeding);
        }
        Map<UUID, BigDecimal> amounts = sharing.stream().collect(Collectors.toMap(Typed::installmentId, Typed::amount));
        return account.money().rows().stream()
                .filter(row -> amounts.containsKey(row.id()))
                .map(row -> new Line(row.id(), amounts.get(row.id())))
                .toList();
    }

    /**
     * Locks what the sharing touches ({@link MoneyLocks}) and checks it again.
     */
    Locked lock(Account before, List<Typed> sharing) {
        resolve(before, sharing);
        if (sharing.isEmpty()) {
            return new Locked(before, List.of());
        }
        Set<UUID> ids = sharing.stream().map(Typed::installmentId).collect(Collectors.toSet());
        List<AccountRow> touched = before.money().rows().stream()
                .filter(row -> ids.contains(row.id()))
                .toList();
        locks.installments(before.establishmentId(), touched);
        Account now = accounts.require(before.establishmentId(), before.familyId());
        return new Locked(now, resolve(now, sharing));
    }

    private static String field(int index) {
        return "sharing[" + index + "]";
    }
}
