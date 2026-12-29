package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.CHEQUE_CLEARED;
import static com.myschool.finance.FinanceAuditActions.CHEQUE_PUT_BACK;
import static com.myschool.finance.FinanceAuditActions.CHEQUE_REJECTED;
import static com.myschool.finance.FinanceAuditActions.CHEQUE_RETURNED;
import static com.myschool.finance.FinanceAuditActions.CREDIT_USED;
import static com.myschool.finance.FinanceAuditActions.CREDIT_USE_UNDONE;
import static com.myschool.finance.FinanceAuditActions.PAYMENT_CANCELLED;
import static com.myschool.finance.FinanceAuditActions.REFUND_CANCELLED;
import static com.myschool.finance.FinanceAuditActions.REFUND_RECORDED;
import static com.myschool.finance.FinanceAuditActions.TARGET_CREDIT_USE;
import static com.myschool.finance.FinanceAuditActions.TARGET_PAYMENT;
import static com.myschool.finance.FinanceAuditActions.TARGET_PAYMENT_MEANS;
import static com.myschool.finance.FinanceAuditActions.TARGET_REFUND;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;

import com.myschool.api.model.CancelReasonRequest;
import com.myschool.api.model.CreditUseRequest;
import com.myschool.api.model.FamilyAccount;
import com.myschool.api.model.PaymentEffect;
import com.myschool.api.model.PaymentEffectRequest;
import com.myschool.api.model.PaymentMeansClearRequest;
import com.myschool.api.model.PaymentMeansRejectRequest;
import com.myschool.api.model.PaymentMeansReturnRequest;
import com.myschool.api.model.ProposedLine;
import com.myschool.api.model.RefundRequest;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.NewLine;
import com.myschool.finance.internal.domain.CreditUse;
import com.myschool.finance.internal.domain.CreditUseRepository;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeans.RejectionReason;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.PaymentSearch;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.finance.internal.domain.ReceiptRepository;
import com.myschool.finance.internal.domain.Refund;
import com.myschool.finance.internal.domain.RefundLine;
import com.myschool.finance.internal.domain.RefundLineRepository;
import com.myschool.finance.internal.domain.RefundRepository;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.finance.internal.service.MoneyPlanner.Means;
import com.myschool.finance.internal.service.MoneyPlanner.Plan;
import com.myschool.finance.internal.service.MoneyPlanner.Snapshot;
import com.myschool.finance.internal.service.MoneyPlanner.Taken;
import com.myschool.finance.internal.service.SharingChecks.Typed;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * Everything that moves money already recorded: status of a cheque or a traite, credit, refund, cancellation (F-105
 * AC-18..AC-27, AC-37..AC-39), and the effect of each before confirming. {@link MoneyPlanner} decides; here it is
 * locked, written and audited.
 */
@Service
@RequiredArgsConstructor
public class MoneyService {

    private static final String[] MANAGE = {"OWNER", "DIRECTOR"};
    private static final String[] CASH_CHEQUES = {"OWNER", "DIRECTOR", "ACCOUNTANT"};

    private final MoneyReader reader;
    private final MoneyLocks locks;
    private final FamilyAccounts accounts;
    private final FamilyAccountService accountService;
    private final SharingChecks checks;
    private final FeeReviewService feeReviews;
    private final PaymentViews views;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final AllocationStore allocations;
    private final PaymentSearch search;
    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final ChequeStatus chequeStatus;
    private final ReceiptRepository receiptRepository;
    private final PaymentClicks clicks;
    private final CreditUseRepository creditUses;
    private final RefundRepository refunds;
    private final RefundLineRepository refundLines;
    private final EstablishmentAccess access;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;
    private final EntityManager entityManager;
    private final Clock clock;

    // ------------------------------------------------------------------------------------- cheques and traites

    /** AC-19. */
    public com.myschool.api.model.Payment clear(
            UUID establishmentId, UUID paymentId, UUID meansId, PaymentMeansClearRequest request) {
        return changeStatus(
                establishmentId,
                paymentId,
                meansId,
                request.getVersion(),
                new StatusChange(CHEQUE_CLEARED, Status.CLEARED, request.getDate(), null, null));
    }

    /** AC-20. */
    public com.myschool.api.model.Payment reject(
            UUID establishmentId, UUID paymentId, UUID meansId, PaymentMeansRejectRequest request) {
        return changeStatus(
                establishmentId,
                paymentId,
                meansId,
                request.getVersion(),
                new StatusChange(
                        CHEQUE_REJECTED,
                        Status.REJECTED,
                        request.getDate(),
                        RejectionReason.valueOf(request.getReason().name()),
                        null));
    }

    /** AC-21. */
    public com.myschool.api.model.Payment giveBack(
            UUID establishmentId, UUID paymentId, UUID meansId, PaymentMeansReturnRequest request) {
        return changeStatus(
                establishmentId,
                paymentId,
                meansId,
                request.getVersion(),
                new StatusChange(
                        CHEQUE_RETURNED, Status.RETURNED, request.getDate(), null, reason(request.getReason())));
    }

    /** AC-22. */
    public com.myschool.api.model.Payment putBack(UUID establishmentId, UUID paymentId, UUID meansId, Long version) {
        return changeStatus(
                establishmentId,
                paymentId,
                meansId,
                version,
                new StatusChange(CHEQUE_PUT_BACK, Status.RECEIVED, null, null, null));
    }

    /** @param date null = put back, today */
    private record StatusChange(
            String action,
            Status to,
            @Nullable LocalDate date,
            @Nullable RejectionReason rejectionReason,
            @Nullable String returnReason) {

        Plan plan(Snapshot now, Means means) {
            return switch (to) {
                case CLEARED -> MoneyPlanner.clear(now, means);
                case REJECTED, RETURNED -> MoneyPlanner.stop(now, means);
                case RECEIVED -> MoneyPlanner.putBack(now, means);
            };
        }

        String releaseReason() {
            return to == Status.REJECTED ? "MEANS_REJECTED" : "MEANS_RETURNED";
        }
    }

    private com.myschool.api.model.Payment changeStatus(
            UUID establishmentId, UUID paymentId, UUID meansId, Long version, StatusChange change) {
        return write(
                change.action(),
                TARGET_PAYMENT_MEANS,
                meansId,
                establishmentId,
                () -> search.familyOfPayment(establishmentId, paymentId),
                ProblemCodes.PAYMENT_NOT_FOUND,
                familyId -> {
                    Payment payment = payment(establishmentId, paymentId, version);
                    if (find(reader.means(payment), meansId) == null) {
                        throw ApiProblemException.notFound(ProblemCodes.PAYMENT_MEANS_NOT_FOUND);
                    }
                    LocalDate today = planViews.today();
                    if (change.date() != null
                            && (change.date().isAfter(today) || change.date().isBefore(payment.getPaymentDate()))) {
                        throw new FieldValidationException("date", ProblemCodes.VALIDATION_INVALID);
                    }
                    if (payment.getCancelledAt() != null) {
                        throw ApiProblemException.conflict(ProblemCodes.PAYMENT_CANCELLED);
                    }
                    Plan plan = locked(establishmentId, List.of(meansId), () -> {
                        Means means = find(reader.means(payment), meansId);
                        return change.plan(reader.snapshot(establishmentId, familyId, List.of(means)), means);
                    });
                    PaymentMeans means = meansRepository.findById(meansId).orElseThrow();
                    requireDeposit(change, means);
                    Instant now = chequeStatus.nextChange(means);
                    move(establishmentId, plan, change.releaseReason(), now, null);
                    chequeStatus.change(
                            means, change.to(), change.date(), change.rejectionReason(), change.returnReason(), now);
                    entityManager.lock(payment, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
                    entityManager.flush();
                    return new Done<>(meansId, () -> views.payment(payment));
                });
    }

    /** F-106 AC-24, AC-27: not before it went to the bank, and not returned while it is there. */
    private static void requireDeposit(StatusChange change, PaymentMeans means) {
        if (means.getDepositedOn() == null) {
            return;
        }
        if (change.to() == Status.RETURNED) {
            throw ApiProblemException.conflict(ProblemCodes.CHEQUE_DEPOSITED);
        }
        if (change.date() != null && change.date().isBefore(means.getDepositedOn())) {
            throw new FieldValidationException("date", ProblemCodes.VALIDATION_INVALID);
        }
    }

    private static @Nullable Means find(List<Means> means, UUID meansId) {
        return means.stream()
                .filter(item -> item.id().equals(meansId))
                .findFirst()
                .orElse(null);
    }

    // ------------------------------------------------------------------------------------- cancel a payment

    /** AC-38, AC-39. */
    public com.myschool.api.model.Payment cancel(UUID establishmentId, UUID paymentId, CancelReasonRequest request) {
        return cancel(establishmentId, paymentId, request, payment -> {});
    }

    /**
     * F-106 AC-52: the same for one's own click, for a few minutes, whatever the role. The receipt is locked, so that it
     * is not opened at the same moment.
     */
    public com.myschool.api.model.Payment undoClick(UUID establishmentId, UUID paymentId, CancelReasonRequest request) {
        return cancel(establishmentId, paymentId, request, payment -> {
            Receipt receipt = receiptRepository.lockByPaymentId(paymentId).orElseThrow();
            if (!clicks.undoableByCaller(payment, receipt)) {
                throw ApiProblemException.conflict(ProblemCodes.PAYMENT_UNDO_NOT_ALLOWED);
            }
        });
    }

    private com.myschool.api.model.Payment cancel(
            UUID establishmentId, UUID paymentId, CancelReasonRequest request, Consumer<Payment> allowed) {
        return write(
                PAYMENT_CANCELLED,
                TARGET_PAYMENT,
                paymentId,
                establishmentId,
                () -> search.familyOfPayment(establishmentId, paymentId),
                ProblemCodes.PAYMENT_NOT_FOUND,
                familyId -> {
                    String reason = reason(request.getReason());
                    allowed.accept(paymentRepository
                            .findByIdAndEstablishmentId(paymentId, establishmentId)
                            .orElseThrow());
                    Payment payment = payment(establishmentId, paymentId, request.getVersion());
                    if (payment.getCancelledAt() != null) {
                        throw ApiProblemException.conflict(ProblemCodes.PAYMENT_CANCELLED);
                    }
                    List<UUID> meansIds =
                            reader.means(payment).stream().map(Means::id).toList();
                    Plan plan = locked(establishmentId, meansIds, () -> {
                        List<Means> means = reader.means(payment);
                        return MoneyPlanner.cancel(reader.snapshot(establishmentId, familyId, means), means);
                    });
                    Instant now = now();
                    move(establishmentId, plan, "PAYMENT_CANCELLED", now, null);
                    payment.setCancelledAt(now);
                    payment.setCancelledOn(day(now));
                    payment.setCancelledBy(user());
                    payment.setCancelReason(reason);
                    paymentRepository.saveAndFlush(payment);
                    return new Done<>(paymentId, () -> views.payment(payment));
                });
    }

    // ------------------------------------------------------------------------------------- credit

    /** AC-25: no receipt, no new money. */
    public FamilyAccount useCredit(UUID establishmentId, UUID familyId, CreditUseRequest request) {
        return write(
                CREDIT_USED,
                TARGET_CREDIT_USE,
                null,
                establishmentId,
                () -> Optional.of(familyId),
                ProblemCodes.FAMILY_NOT_FOUND,
                id -> {
                    List<Typed> sharing = PaymentRules.typed(request.getSharing());
                    SharingChecks.checkShape(sharing, FamilyMoney.sum(sharing.stream(), Typed::amount));
                    String hash = PaymentRules.hash(establishmentId, familyId, request);
                    Optional<CreditUse> known = creditUses.findByIdempotencyKey(request.getIdempotencyKey());
                    if (known.isPresent()) {
                        requireSame(known.get().getRequestHash(), hash);
                        return new Done<>(null, () -> accountService.get(establishmentId, familyId));
                    }
                    Account before = accounts.require(establishmentId, familyId);
                    List<Line> lines = checks.lock(before, sharing).lines();
                    allocations.lockMeans(before.money().credits().stream()
                            .map(AllocationStore.Source::meansId)
                            .toList());
                    Plan plan = accepted(
                            MoneyPlanner.useCredit(reader.snapshot(establishmentId, familyId, List.of()), lines));
                    CreditUse use = unique(() -> creditUses.saveAndFlush(CreditUse.builder()
                            .establishmentId(establishmentId)
                            .familyId(familyId)
                            .idempotencyKey(request.getIdempotencyKey())
                            .requestHash(hash)
                            .recordedAt(now())
                            .build()));
                    move(establishmentId, plan, "", now(), use.getId());
                    allocations.touchPayments(plan.added().stream()
                            .map(MoneyPlanner.Line::meansId)
                            .distinct()
                            .toList());
                    return new Done<>(use.getId(), () -> accountService.get(establishmentId, familyId));
                });
    }

    /** AC-26: what is still live of the use. */
    public void undoCreditUse(UUID establishmentId, UUID creditUseId) {
        write(
                CREDIT_USE_UNDONE,
                TARGET_CREDIT_USE,
                creditUseId,
                establishmentId,
                () -> creditUses
                        .findByIdAndEstablishmentId(creditUseId, establishmentId)
                        .map(CreditUse::getFamilyId),
                ProblemCodes.CREDIT_USE_NOT_FOUND,
                familyId -> {
                    CreditUse use = creditUses
                            .findByIdAndEstablishmentId(creditUseId, establishmentId)
                            .orElseThrow();
                    if (use.getUndoneAt() != null) {
                        throw ApiProblemException.conflict(ProblemCodes.CREDIT_USE_UNDONE);
                    }
                    List<UUID> meansIds = reader.meansOfUse(establishmentId, familyId, creditUseId).stream()
                            .map(Means::id)
                            .toList();
                    Plan plan =
                            locked(establishmentId, meansIds, () -> planUndo(establishmentId, familyId, creditUseId));
                    Instant now = now();
                    move(establishmentId, plan, "CREDIT_USE_UNDONE", now, null);
                    use.setUndoneAt(now);
                    use.setUndoneBy(user());
                    creditUses.saveAndFlush(use);
                    allocations.touchPayments(meansIds);
                    return new Done<>(creditUseId, () -> null);
                });
    }

    private Plan planUndo(UUID establishmentId, UUID familyId, UUID creditUseId) {
        List<Means> means = reader.meansOfUse(establishmentId, familyId, creditUseId);
        return MoneyPlanner.undoUse(reader.snapshot(establishmentId, familyId, means), means);
    }

    // ------------------------------------------------------------------------------------- refund

    /** AC-27. */
    public com.myschool.api.model.Refund refund(UUID establishmentId, UUID familyId, RefundRequest request) {
        return write(
                REFUND_RECORDED,
                TARGET_REFUND,
                null,
                establishmentId,
                () -> Optional.of(familyId),
                ProblemCodes.FAMILY_NOT_FOUND,
                id -> {
                    BigDecimal amount = PaymentRules.amount(request.getAmount(), "amount");
                    String reason = reason(request.getReason());
                    String hash = PaymentRules.hash(establishmentId, familyId, request, reason);
                    Optional<Refund> known = refunds.findByIdempotencyKey(request.getIdempotencyKey());
                    if (known.isPresent()) {
                        requireSame(known.get().getRequestHash(), hash);
                        return new Done<>(null, () -> views.refund(known.get()));
                    }
                    if (request.getRefundDate().isAfter(planViews.today())) {
                        throw new FieldValidationException("refundDate", ProblemCodes.VALIDATION_INVALID);
                    }
                    Account account = accounts.require(establishmentId, familyId);
                    List<UUID> meansIds = account.money().credits().stream()
                            .map(AllocationStore.Source::meansId)
                            .toList();
                    Plan plan = locked(
                            establishmentId,
                            meansIds,
                            () -> MoneyPlanner.refund(reader.snapshot(establishmentId, familyId, List.of()), amount));
                    Instant now = now();
                    Refund refund = unique(() -> refunds.saveAndFlush(Refund.builder()
                            .establishmentId(establishmentId)
                            .familyId(familyId)
                            .amount(amount)
                            .method(PaymentMeans.Method.valueOf(
                                    request.getMethod().name()))
                            .refundDate(request.getRefundDate())
                            .recordedAt(now)
                            .recordedOn(day(now))
                            .reason(reason)
                            .idempotencyKey(request.getIdempotencyKey())
                            .requestHash(hash)
                            .build()));
                    refundLines.saveAllAndFlush(plan.taken().stream()
                            .map(taken -> RefundLine.builder()
                                    .establishmentId(establishmentId)
                                    .refundId(refund.getId())
                                    .paymentMeansId(taken.meansId())
                                    .amount(taken.amount())
                                    .build())
                            .toList());
                    allocations.touchPayments(
                            plan.taken().stream().map(Taken::meansId).toList());
                    return new Done<>(refund.getId(), () -> views.refund(refund));
                });
    }

    /** AC-39: the amount is credit again. */
    public com.myschool.api.model.Refund cancelRefund(
            UUID establishmentId, UUID refundId, CancelReasonRequest request) {
        return write(
                REFUND_CANCELLED,
                TARGET_REFUND,
                refundId,
                establishmentId,
                () -> refunds.findByIdAndEstablishmentId(refundId, establishmentId)
                        .map(Refund::getFamilyId),
                ProblemCodes.REFUND_NOT_FOUND,
                familyId -> {
                    String reason = reason(request.getReason());
                    Refund refund = refunds.findByIdAndEstablishmentId(refundId, establishmentId)
                            .orElseThrow();
                    checkVersion(refund.getVersion(), request.getVersion());
                    if (refund.getCancelledAt() != null) {
                        throw ApiProblemException.conflict(ProblemCodes.REFUND_CANCELLED);
                    }
                    List<Taken> taken = reader.taken(refundId);
                    List<UUID> meansIds = taken.stream().map(Taken::meansId).toList();
                    locked(
                            establishmentId,
                            meansIds,
                            () -> MoneyPlanner.cancelRefund(
                                    reader.snapshot(establishmentId, familyId, List.of()), taken));
                    Instant now = now();
                    refund.setCancelledAt(now);
                    refund.setCancelledOn(day(now));
                    refund.setCancelledBy(user());
                    refund.setCancelReason(reason);
                    refunds.saveAndFlush(refund);
                    allocations.touchPayments(meansIds);
                    return new Done<>(refundId, () -> views.refund(refund));
                });
    }

    // ------------------------------------------------------------------------------------- effect

    /**
     * What an action would do (contract {@code previewPaymentEffect}): the same plan, nothing written. A refusal of the
     * action is {@code blockedBy}; a wrong field, a missing right or an unknown record answers as the action does.
     */
    public PaymentEffect effect(UUID establishmentId, PaymentEffectRequest request) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            requireRole(establishmentId, request);
            Preview preview = switch (request.getAction()) {
                case CLEAR_MEANS -> statusEffect(establishmentId, request, MoneyPlanner::clear);
                case REJECT_MEANS -> statusEffect(establishmentId, request, MoneyPlanner::stop);
                case RETURN_MEANS -> statusEffect(establishmentId, request, this::giveBackPlan);
                case PUT_BACK_MEANS -> statusEffect(establishmentId, request, MoneyPlanner::putBack);
                case CANCEL_PAYMENT -> cancelEffect(establishmentId, request);
                case USE_CREDIT -> useEffect(establishmentId, request);
                case UNDO_CREDIT_USE -> undoEffect(establishmentId, request);
                case REFUND -> refundEffect(establishmentId, request);
                case CANCEL_REFUND -> cancelRefundEffect(establishmentId, request);
                case RELEASE_REVIEW -> reviewEffect(establishmentId, request);
            };
            return view(preview);
        });
    }

    private record Preview(Snapshot before, Plan plan) {}

    private void requireRole(UUID establishmentId, PaymentEffectRequest request) {
        boolean allowed = switch (request.getAction()) {
            case USE_CREDIT -> true;
            case CLEAR_MEANS, REJECT_MEANS -> access.can(establishmentId, CASH_CHEQUES);
            default -> access.can(establishmentId, MANAGE);
        };
        if (!allowed) {
            throw new AccessDeniedException("Not a role of this action");
        }
    }

    private interface MeansPlan {
        Plan plan(Snapshot now, Means means);
    }

    private Preview statusEffect(UUID establishmentId, PaymentEffectRequest request, MeansPlan action) {
        UUID meansId = required(request.getPaymentMeansId(), "paymentMeansId");
        Payment payment = search.paymentOfMeans(establishmentId, meansId)
                .flatMap(paymentRepository::findById)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.PAYMENT_MEANS_NOT_FOUND));
        Means means = find(reader.means(payment), meansId);
        Snapshot now = reader.snapshot(establishmentId, payment.getFamilyId(), List.of(means));
        return new Preview(
                now,
                payment.getCancelledAt() == null
                        ? action.plan(now, means)
                        : MoneyPlanner.refused(now, ProblemCodes.PAYMENT_CANCELLED));
    }

    private Plan giveBackPlan(Snapshot now, Means means) {
        boolean deposited = meansRepository.findById(means.id()).orElseThrow().getDepositedOn() != null;
        return deposited && means.status() == Status.RECEIVED
                ? MoneyPlanner.refused(now, ProblemCodes.CHEQUE_DEPOSITED)
                : MoneyPlanner.stop(now, means);
    }

    private Preview cancelEffect(UUID establishmentId, PaymentEffectRequest request) {
        Payment payment = paymentRepository
                .findByIdAndEstablishmentId(required(request.getPaymentId(), "paymentId"), establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.PAYMENT_NOT_FOUND));
        List<Means> means = reader.means(payment);
        Snapshot now = reader.snapshot(establishmentId, payment.getFamilyId(), means);
        return new Preview(
                now,
                payment.getCancelledAt() == null
                        ? MoneyPlanner.cancel(now, means)
                        : MoneyPlanner.refused(now, ProblemCodes.PAYMENT_CANCELLED));
    }

    /** With {@code amount}: the proposal of AC-7; with {@code sharing}: the lines of the user. */
    private Preview useEffect(UUID establishmentId, PaymentEffectRequest request) {
        Account account = accounts.require(establishmentId, required(request.getFamilyId(), "familyId"));
        Snapshot now = new Snapshot(account.money(), account.money().byId());
        List<Line> lines;
        if (request.getSharing() == null) {
            BigDecimal amount = PaymentRules.amount(required(request.getAmount(), "amount"), "amount");
            if (amount.compareTo(account.money().balance().credit()) > 0) {
                return new Preview(now, MoneyPlanner.refused(now, ProblemCodes.CREDIT_USE_EXCEEDS_CREDIT));
            }
            lines = SharingPlanner.propose(account.money().open(), amount);
        } else {
            List<Typed> typed = request.getSharing().stream()
                    .map(line -> new Typed(line.getInstallmentId(), FeeAdjustmentService.money(line.getAmount()), null))
                    .toList();
            SharingChecks.checkShape(typed, FamilyMoney.sum(typed.stream(), Typed::amount));
            try {
                lines = checks.resolve(account, typed);
            } catch (ApiProblemException e) {
                if (e.getStatus() != HttpStatus.CONFLICT) {
                    throw e;
                }
                return new Preview(now, MoneyPlanner.refused(now, e.getCode()));
            }
        }
        return new Preview(now, MoneyPlanner.useCredit(now, lines));
    }

    private Preview undoEffect(UUID establishmentId, PaymentEffectRequest request) {
        CreditUse use = creditUses
                .findByIdAndEstablishmentId(required(request.getCreditUseId(), "creditUseId"), establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.CREDIT_USE_NOT_FOUND));
        List<Means> means = reader.meansOfUse(establishmentId, use.getFamilyId(), use.getId());
        Snapshot now = reader.snapshot(establishmentId, use.getFamilyId(), means);
        return new Preview(
                now,
                use.getUndoneAt() == null
                        ? MoneyPlanner.undoUse(now, means)
                        : MoneyPlanner.refused(now, ProblemCodes.CREDIT_USE_UNDONE));
    }

    /** {@code END} of an item of "to verify" about amounts (AC-31). */
    private Preview reviewEffect(UUID establishmentId, PaymentEffectRequest request) {
        InstallmentMoney.Change change =
                feeReviews.releaseEffect(establishmentId, required(request.getFeeReviewId(), "feeReviewId"));
        return new Preview(change.before(), change.plan());
    }

    private Preview refundEffect(UUID establishmentId, PaymentEffectRequest request) {
        Account account = accounts.require(establishmentId, required(request.getFamilyId(), "familyId"));
        Snapshot now = new Snapshot(account.money(), account.money().byId());
        return new Preview(
                now, MoneyPlanner.refund(now, PaymentRules.amount(required(request.getAmount(), "amount"), "amount")));
    }

    private Preview cancelRefundEffect(UUID establishmentId, PaymentEffectRequest request) {
        Refund refund = refunds.findByIdAndEstablishmentId(required(request.getRefundId(), "refundId"), establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.REFUND_NOT_FOUND));
        Snapshot now = reader.snapshot(establishmentId, refund.getFamilyId(), List.of());
        return new Preview(
                now,
                refund.getCancelledAt() == null
                        ? MoneyPlanner.cancelRefund(now, reader.taken(refund.getId()))
                        : MoneyPlanner.refused(now, ProblemCodes.REFUND_CANCELLED));
    }

    private PaymentEffect view(Preview preview) {
        Plan plan = preview.plan();
        return new PaymentEffect()
                .balanceBefore(AccountViews.balance(preview.before().family()))
                .balanceAfter(AccountViews.balance(plan.after()))
                .creditToOtherFamily(AccountViews.creditToOtherFamily(plan))
                .dueAgain(lines(plan.lost(), plan.rows()))
                .pays(lines(plan.gained(), preview.before().rows()))
                .blockedBy(plan.refusal())
                .blockingRefunds(views.refunds(plan.blockingRefunds()));
    }

    /** Oldest due first. */
    private List<ProposedLine> lines(Map<UUID, BigDecimal> amounts, Map<UUID, AccountRow> rows) {
        LocalDate today = planViews.today();
        return amounts.keySet().stream()
                .map(rows::get)
                .filter(Objects::nonNull)
                .sorted(AccountRow.OLDEST_FIRST)
                .map(row -> new ProposedLine()
                        .installment(AccountViews.installment(row, today))
                        .amount(FeePlanViews.money(amounts.get(row.id()))))
                .toList();
    }

    // ------------------------------------------------------------------------------------- one action

    /** @param targetId null = sent again: already audited */
    private record Done<T>(@Nullable UUID targetId, Supplier<T> answer) {}

    /** In the transaction, with the money of the family locked before any row. Failures are audited too. */
    private <T> T write(
            String action,
            String targetType,
            @Nullable UUID targetId,
            UUID establishmentId,
            Supplier<Optional<UUID>> family,
            String notFound,
            Function<UUID, Done<T>> work) {
        Optional<UUID> familyId = transactions.readOnly(family);
        AuditEntry template = AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(targetType, targetId)
                .build();
        AuditEntry entry =
                familyId.map(id -> template.withContext(TARGET_FAMILY, id)).orElse(template);
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    UUID id = familyId.orElseThrow(() -> ApiProblemException.notFound(notFound));
                    allocations.lockMoneyOfFamily(establishmentId, id);
                    Done<T> done = work.apply(id);
                    if (done.targetId() != null) {
                        auditLog.record(entry.withTargetId(done.targetId()));
                    }
                    return done.answer().get();
                }));
    }

    /** Plans, locks what the plan touches, then plans again on what is there now. */
    private Plan locked(UUID establishmentId, Collection<UUID> meansIds, Supplier<Plan> planner) {
        Plan first = accepted(planner.get());
        locks.installments(
                establishmentId,
                first.installments().stream()
                        .map(first.rows()::get)
                        .filter(Objects::nonNull)
                        .toList());
        allocations.lockMeans(meansIds);
        Plan plan = accepted(planner.get());
        if (!first.installments().containsAll(plan.installments())) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        return plan;
    }

    private static Plan accepted(Plan plan) {
        if (plan.refusal() != null) {
            throw ApiProblemException.conflict(plan.refusal());
        }
        return plan;
    }

    private void move(UUID establishmentId, Plan plan, String releaseReason, Instant at, @Nullable UUID creditUseId) {
        allocations.release(plan.released().stream().map(MoneyPlanner.Line::id).toList(), releaseReason, at);
        List<NewLine> added = new ArrayList<>();
        for (MoneyPlanner.Line line : plan.added()) {
            added.add(PaymentRules.newLine(
                    line.meansId(),
                    line.amount(),
                    creditUseId == null ? line.creditUseId() : creditUseId,
                    plan.rows().get(line.installmentId())));
        }
        allocations.insert(establishmentId, added);
    }

    private Payment payment(UUID establishmentId, UUID paymentId, Long version) {
        Payment payment = paymentRepository
                .findByIdAndEstablishmentId(paymentId, establishmentId)
                .orElseThrow();
        checkVersion(payment.getVersion(), version);
        return payment;
    }

    private static void checkVersion(Long current, Long expected) {
        if (!Objects.equals(current, expected)) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
    }

    private static void requireSame(String saved, String hash) {
        if (!saved.equals(hash)) {
            throw ApiProblemException.conflict(ProblemCodes.PAYMENT_KEY_REUSED);
        }
    }

    /** The key is unique in the organization: another family may use it at the same moment. */
    private static <T> T unique(Supplier<T> save) {
        try {
            return save.get();
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.isUniqueViolation(e, "uq_credit_use_idempotency_key")
                            || DataIntegrity.isUniqueViolation(e, "uq_refund_idempotency_key")
                    ? ApiProblemException.conflict(ProblemCodes.PAYMENT_KEY_REUSED)
                    : e;
        }
    }

    private static String reason(String value) {
        String reason = value.strip();
        if (reason.isEmpty()) {
            throw new FieldValidationException("reason", ProblemCodes.VALIDATION_REQUIRED);
        }
        return reason;
    }

    private static <T> T required(@Nullable T value, String field) {
        if (value == null) {
            throw new FieldValidationException(field, ProblemCodes.VALIDATION_REQUIRED);
        }
        return value;
    }

    private UUID user() {
        return tenantContext.currentUserId().orElseThrow();
    }

    /** As the database keeps it: the same instant finds the lines of a change again. */
    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    private static LocalDate day(Instant at) {
        return LocalDate.ofInstant(at, FeePlanViews.TUNIS);
    }
}
