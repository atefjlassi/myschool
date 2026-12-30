package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.CHEQUE_CLEARED;
import static com.myschool.finance.FinanceAuditActions.CHEQUE_DEPOSITED;
import static com.myschool.finance.FinanceAuditActions.CHEQUE_DEPOSIT_REMOVED;
import static com.myschool.finance.FinanceAuditActions.TARGET_PAYMENT_MEANS;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;

import com.myschool.api.model.ChequeBatchResult;
import com.myschool.api.model.ChequeRef;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.domain.PaymentMeansDeposit;
import com.myschool.finance.internal.domain.PaymentMeansDepositRepository;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.PaymentSearch;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * One action on several cheques and traites, all or none (F-106 AC-21 to AC-25). None of the three moves an amount from
 * one installment to another ({@link MoneyPlanner#clear}), but all take the locks of a money action, so that they cannot
 * cross a rejection. Lock order: money of the families by id, students, plans, installments, means by id.
 */
@Service
@RequiredArgsConstructor
public class ChequeBatchService {

    private final PaymentSearch search;
    private final AllocationStore allocations;
    private final FamilyAccounts accounts;
    private final MoneyLocks locks;
    private final ChequeStatus chequeStatus;
    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final PaymentMeansDepositRepository deposits;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;
    private final EntityManager entityManager;
    private final Clock clock;

    /** A cheque of the request with its payment, locked. */
    private record Cheque(PaymentMeans means, Payment payment) {}

    private interface Rule {
        boolean allows(PaymentMeans means);
    }

    private interface Write {
        void apply(PaymentMeans means);
    }

    /** AC-21. */
    public ChequeBatchResult deposit(UUID establishmentId, List<ChequeRef> refs, LocalDate date) {
        return change(
                CHEQUE_DEPOSITED,
                establishmentId,
                refs,
                date,
                means -> means.getStatus() == Status.RECEIVED && means.getDepositedOn() == null,
                means -> mark(means, date));
    }

    /** AC-23. */
    public ChequeBatchResult undoDeposit(UUID establishmentId, List<ChequeRef> refs) {
        return change(
                CHEQUE_DEPOSIT_REMOVED,
                establishmentId,
                refs,
                null,
                means -> means.getStatus() == Status.RECEIVED && means.getDepositedOn() != null,
                means -> mark(means, null));
    }

    /** AC-24: the effect of {@link MoneyService#clear} on each. */
    public ChequeBatchResult clear(UUID establishmentId, List<ChequeRef> refs, LocalDate date) {
        return change(
                CHEQUE_CLEARED,
                establishmentId,
                refs,
                date,
                means -> means.getStatus() == Status.RECEIVED,
                means -> chequeStatus.change(means, Status.CLEARED, date, null, null, chequeStatus.nextChange(means)));
    }

    private void mark(PaymentMeans means, @Nullable LocalDate date) {
        means.setDepositedOn(date);
        deposits.save(PaymentMeansDeposit.builder()
                .paymentMeansId(means.getId())
                .depositedOn(date)
                .changedAt(clock.instant().truncatedTo(ChronoUnit.MICROS))
                .build());
    }

    // ------------------------------------------------------------------------------------- one action

    /** @param date null = the action has none */
    private ChequeBatchResult change(
            String action,
            UUID establishmentId,
            List<ChequeRef> refs,
            @Nullable LocalDate date,
            Rule rule,
            Write write) {
        AuditEntry template = AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_PAYMENT_MEANS, null)
                .build();
        return auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    requireOnce(refs);
                    List<Cheque> cheques = locked(establishmentId, refs);
                    check(refs, cheques, rule);
                    checkDate(cheques, date);
                    for (Cheque cheque : cheques) {
                        write.apply(cheque.means());
                        auditLog.record(template.withTargetId(cheque.means().getId())
                                .withContext(TARGET_FAMILY, cheque.payment().getFamilyId()));
                    }
                    // one step for a payment, also with two of its cheques
                    cheques.stream()
                            .map(Cheque::payment)
                            .distinct()
                            .forEach(payment -> entityManager.lock(payment, LockModeType.PESSIMISTIC_FORCE_INCREMENT));
                    entityManager.flush();
                    return new ChequeBatchResult().changed(cheques.size());
                }));
    }

    private static void requireOnce(List<ChequeRef> refs) {
        List<FieldError> errors = new ArrayList<>();
        Set<UUID> seen = new HashSet<>();
        for (int i = 0; i < refs.size(); i++) {
            if (!seen.add(refs.get(i).getId())) {
                errors.add(new FieldError(field(i) + ".id", ProblemCodes.VALIDATION_INVALID));
            }
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    /**
     * In the order of the request. {@code 404} for one of another establishment or organization: the whole request is
     * refused (AC-38). Nothing is loaded by Hibernate before the money of the families is locked.
     */
    private List<Cheque> locked(UUID establishmentId, List<ChequeRef> refs) {
        List<UUID> ids = refs.stream().map(ChequeRef::getId).toList();
        Map<UUID, UUID> families = search.familiesOfMeans(establishmentId, ids);
        if (families.size() < ids.size()) {
            throw ApiProblemException.notFound(ProblemCodes.PAYMENT_MEANS_NOT_FOUND);
        }
        families.values().stream()
                .distinct()
                .sorted()
                .forEach(family -> allocations.lockMoneyOfFamily(establishmentId, family));
        List<UUID> installments = allocations.ofMeans(ids).stream()
                .filter(AllocationStore.Line::live)
                .map(AllocationStore.Line::installmentId)
                .distinct()
                .toList();
        locks.installments(establishmentId, accounts.rowsById(establishmentId, installments));
        allocations.lockMeans(ids);
        Map<UUID, PaymentMeans> means = meansRepository.findAllById(ids).stream()
                .collect(Collectors.toMap(PaymentMeans::getId, Function.identity()));
        Map<UUID, Payment> payments =
                paymentRepository
                        .findAllById(means.values().stream()
                                .map(PaymentMeans::getPaymentId)
                                .distinct()
                                .toList())
                        .stream()
                        .collect(Collectors.toMap(Payment::getId, Function.identity()));
        return ids.stream()
                .map(means::get)
                .map(item -> new Cheque(item, payments.get(item.getPaymentId())))
                .toList();
    }

    /** AC-25: says which ones. */
    private static void check(List<ChequeRef> refs, List<Cheque> cheques, Rule rule) {
        List<FieldError> errors = new ArrayList<>();
        for (int i = 0; i < cheques.size(); i++) {
            Cheque cheque = cheques.get(i);
            String code = !cheque.payment().getVersion().equals(refs.get(i).getVersion())
                    ? ProblemCodes.RESOURCE_CONFLICT
                    : cheque.payment().getCancelledAt() != null
                            ? ProblemCodes.PAYMENT_CANCELLED
                            : !rule.allows(cheque.means()) ? ProblemCodes.CHEQUE_INVALID_STATUS : null;
            if (code != null) {
                errors.add(new FieldError(field(i), code));
            }
        }
        if (!errors.isEmpty()) {
            throw ApiProblemException.conflict(errors.getFirst().code(), errors);
        }
    }

    /** Not in the future, not before the payment (AC-21), not before the deposit (AC-24). */
    private void checkDate(List<Cheque> cheques, @Nullable LocalDate date) {
        if (date == null) {
            return;
        }
        boolean early = cheques.stream()
                .anyMatch(cheque -> date.isBefore(cheque.payment().getPaymentDate())
                        || cheque.means().getDepositedOn() != null
                                && date.isBefore(cheque.means().getDepositedOn()));
        if (early || date.isAfter(planViews.today())) {
            throw new FieldValidationException("date", ProblemCodes.VALIDATION_INVALID);
        }
    }

    private static String field(int index) {
        return "cheques[" + index + "]";
    }
}
