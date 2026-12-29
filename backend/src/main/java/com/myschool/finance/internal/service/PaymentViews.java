package com.myschool.finance.internal.service;

import com.myschool.api.model.AccountFamily;
import com.myschool.api.model.AccountStudent;
import com.myschool.api.model.ChequeRejectionReason;
import com.myschool.api.model.MoneyCancellation;
import com.myschool.api.model.MoneyPerson;
import com.myschool.api.model.PaymentAction;
import com.myschool.api.model.PaymentCreditUse;
import com.myschool.api.model.PaymentHistoryItem;
import com.myschool.api.model.PaymentHistoryType;
import com.myschool.api.model.PaymentLine;
import com.myschool.api.model.PaymentListItem;
import com.myschool.api.model.PaymentMeansAction;
import com.myschool.api.model.PaymentMeansStatus;
import com.myschool.api.model.PaymentMethod;
import com.myschool.api.model.PaymentMethodCount;
import com.myschool.api.model.PaymentPage;
import com.myschool.api.model.PaymentReceipt;
import com.myschool.api.model.PaymentStatus;
import com.myschool.api.model.PersonNames;
import com.myschool.api.model.PossibleDuplicatePayment;
import com.myschool.api.model.PossibleDuplicateReason;
import com.myschool.api.model.ReceiptRef;
import com.myschool.api.model.ReceiptWarning;
import com.myschool.api.model.RefundMethod;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.Line;
import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.CreditUse;
import com.myschool.finance.internal.domain.CreditUseRepository;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.domain.PaymentMeansDeposit;
import com.myschool.finance.internal.domain.PaymentMeansDepositRepository;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentMeansStatusChange;
import com.myschool.finance.internal.domain.PaymentMeansStatusChangeRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.PaymentSearch;
import com.myschool.finance.internal.domain.PaymentSearch.Hits;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.finance.internal.domain.ReceiptRepository;
import com.myschool.finance.internal.domain.Refund;
import com.myschool.finance.internal.domain.RefundLine;
import com.myschool.finance.internal.domain.RefundLineRepository;
import com.myschool.finance.internal.domain.RefundRepository;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.student.FamilyChild;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Builds the API views of payments (F-105). Call inside a transaction, after a flush. */
@Component
@RequiredArgsConstructor
class PaymentViews {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);

    private final FamilyAccounts accounts;
    private final AccountViews accountViews;
    private final AllocationStore allocations;
    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final ReceiptRepository receiptRepository;
    private final CreditUseRepository creditUseRepository;
    private final PaymentMeansStatusChangeRepository statusChanges;
    private final PaymentMeansDepositRepository deposits;
    private final RefundRepository refundRepository;
    private final RefundLineRepository refundLines;
    private final EstablishmentAccess access;
    private final PaymentSearch search;
    private final StudentApi studentApi;
    private final EstablishmentApi establishmentApi;

    // ------------------------------------------------------------------------------------- one payment

    /** What the caller may do is for them; a refusal by the state of the money comes with the effect. */
    com.myschool.api.model.Payment payment(Payment payment) {
        UUID establishmentId = payment.getEstablishmentId();
        Account account =
                accounts.load(establishmentId, List.of(payment.getFamilyId())).get(payment.getFamilyId());
        List<PaymentMeans> means = meansRepository.findByPaymentIdOrderByLineNoAsc(payment.getId());
        List<Line> lines =
                allocations.ofMeans(means.stream().map(PaymentMeans::getId).toList());
        Map<UUID, List<Line>> byMeans = lines.stream().collect(Collectors.groupingBy(Line::meansId));
        Map<UUID, CreditUse> uses = creditUseRepository
                .findByIdIn(lines.stream()
                        .map(Line::creditUseId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(CreditUse::getId, Function.identity()));
        Map<UUID, BigDecimal> free =
                account.money().sources().stream().collect(Collectors.toMap(Source::meansId, Source::free));
        Map<UUID, AccountStudent> students =
                studentApi
                        .children(lines.stream().map(Line::studentId).distinct().toList())
                        .stream()
                        .collect(Collectors.toMap(FamilyChild::id, accountViews::student));
        List<UUID> meansIds = means.stream().map(PaymentMeans::getId).toList();
        List<PaymentMeansStatusChange> changes = statusChanges.findByPaymentMeansIdIn(meansIds);
        List<PaymentMeansDeposit> marks = deposits.findByPaymentMeansIdIn(meansIds);
        List<Refund> refunds = refundRepository.findByIdInOrderByRecordedAtDescIdDesc(
                refundLines.findByPaymentMeansIdIn(meansIds).stream()
                        .map(RefundLine::getRefundId)
                        .collect(Collectors.toSet()));
        Function<UUID, MoneyPerson> people = accountViews.people(Stream.of(
                        Stream.of(payment.getRecordedBy(), payment.getCancelledBy()),
                        uses.values().stream().flatMap(use -> Stream.of(use.getCreatedBy(), use.getUndoneBy())),
                        changes.stream().map(PaymentMeansStatusChange::getCreatedBy),
                        marks.stream().map(PaymentMeansDeposit::getCreatedBy),
                        lines.stream().map(Line::releasedBy),
                        refunds.stream().flatMap(refund -> Stream.of(refund.getCreatedBy(), refund.getCancelledBy())))
                .flatMap(ids -> ids)
                .collect(Collectors.toCollection(ArrayList::new)));
        Rights rights = new Rights(
                access.can(establishmentId, "OWNER", "DIRECTOR"),
                access.can(establishmentId, "OWNER", "DIRECTOR", "ACCOUNTANT"),
                allocations.usesWithLiveLines(uses.keySet()));
        BigDecimal refundable = FamilyMoney.sum(
                account.money().sources().stream()
                        .filter(source -> source.cashed() && meansIds.contains(source.meansId())),
                Source::free);
        Receipt receipt = receiptRepository.findByPaymentId(payment.getId()).orElseThrow();
        ReceiptContent content = ReceiptContent.fromJson(receipt.getContent());
        boolean arabic = content.establishment().nameAr() != null
                || establishmentApi.findSummary(establishmentId).orElseThrow().nameAr() != null;
        return new com.myschool.api.model.Payment()
                .id(payment.getId())
                .version(payment.getVersion())
                .establishment(accountViews.establishment(establishmentId))
                .family(accountViews.family(account))
                .payer(new PersonNames()
                        .lastNameFr(payment.getPayerLastNameFr())
                        .firstNameFr(payment.getPayerFirstNameFr())
                        .lastNameAr(payment.getPayerLastNameAr())
                        .firstNameAr(payment.getPayerFirstNameAr()))
                .paymentDate(payment.getPaymentDate())
                .recordedAt(offset(payment.getRecordedAt()))
                .recordedBy(people.apply(payment.getRecordedBy()))
                .total(FeePlanViews.money(payment.getTotal()))
                .credit(FeePlanViews.money(
                        FamilyMoney.sum(means.stream(), item -> free.getOrDefault(item.getId(), ZERO))))
                .status(status(payment, means))
                .means(means.stream()
                        .map(item -> means(
                                payment,
                                item,
                                byMeans.getOrDefault(item.getId(), List.of()),
                                free.getOrDefault(item.getId(), ZERO),
                                uses,
                                students,
                                people,
                                rights))
                        .toList())
                .refunds(refunds.stream()
                        .map(refund -> refund(refund, people, rights.manage()))
                        .toList())
                .cancellation(cancellation(payment, people))
                .receipt(new PaymentReceipt()
                        .academicYearLabel(receipt.getYearLabel())
                        .number(receipt.getNumber())
                        .opened(receipt.getFirstOpenedAt() != null)
                        .arabicAvailable(arabic))
                .receiptWarnings(Stream.of(
                                content.organization().taxId() == null ? ReceiptWarning.TAX_ID_MISSING : null,
                                arabic ? null : ReceiptWarning.ARABIC_NAME_MISSING)
                        .filter(Objects::nonNull)
                        .toList())
                .balance(AccountViews.balance(account.money()))
                .history(history(payment, means, lines, uses, changes, marks, refunds, people))
                .allowedActions(actions(payment, refundable, rights));
    }

    /**
     * Of the caller, in the establishment.
     *
     * @param liveUses uses of credit with something left to undo
     */
    private record Rights(boolean manage, boolean cashCheques, Set<UUID> liveUses) {}

    private static List<PaymentAction> actions(Payment payment, BigDecimal refundable, Rights rights) {
        if (!rights.manage() || payment.getCancelledAt() != null) {
            return List.of();
        }
        return refundable.signum() > 0
                ? List.of(PaymentAction.CANCEL, PaymentAction.REFUND_CREDIT)
                : List.of(PaymentAction.CANCEL);
    }

    /**
     * By role and status. A deposited cheque keeps {@code RETURN}: its effect says why it is refused (F-106 AC-27).
     */
    static List<PaymentMeansAction> actions(Payment payment, PaymentMeans means, boolean manage, boolean cashCheques) {
        List<PaymentMeansAction> actions = new ArrayList<>();
        if (means.getStatus() == null || payment.getCancelledAt() != null) {
            return actions;
        }
        boolean received = means.getStatus() == Status.RECEIVED;
        if (received && cashCheques) {
            actions.addAll(List.of(
                    PaymentMeansAction.CLEAR,
                    PaymentMeansAction.REJECT,
                    means.getDepositedOn() == null ? PaymentMeansAction.DEPOSIT : PaymentMeansAction.UNDO_DEPOSIT));
        }
        if (manage) {
            actions.add(received ? PaymentMeansAction.RETURN : PaymentMeansAction.PUT_BACK);
        }
        return actions;
    }

    // ------------------------------------------------------------------------------------- refunds

    com.myschool.api.model.Refund refund(Refund refund) {
        return refund(
                refund,
                accountViews.people(new ArrayList<>(Arrays.asList(refund.getCreatedBy(), refund.getCancelledBy()))),
                access.can(refund.getEstablishmentId(), "OWNER", "DIRECTOR"));
    }

    List<com.myschool.api.model.Refund> refunds(Collection<UUID> ids) {
        return refundRepository.findByIdInOrderByRecordedAtDescIdDesc(ids).stream()
                .map(this::refund)
                .toList();
    }

    private static com.myschool.api.model.Refund refund(
            Refund refund, Function<UUID, MoneyPerson> people, boolean manage) {
        return new com.myschool.api.model.Refund()
                .id(refund.getId())
                .version(refund.getVersion())
                .amount(FeePlanViews.money(refund.getAmount()))
                .method(RefundMethod.fromValue(refund.getMethod().name()))
                .refundDate(refund.getRefundDate())
                .reason(refund.getReason())
                .recordedAt(offset(refund.getRecordedAt()))
                .recordedBy(people.apply(refund.getCreatedBy()))
                .cancellation(
                        refund.getCancelledAt() == null
                                ? null
                                : new MoneyCancellation()
                                        .cancelledAt(offset(refund.getCancelledAt()))
                                        .cancelledBy(people.apply(refund.getCancelledBy()))
                                        .reason(refund.getCancelReason())
                                        .samePerson(refund.getCancelledBy().equals(refund.getCreatedBy())))
                .canCancel(manage && refund.getCancelledAt() == null);
    }

    // ------------------------------------------------------------------------------------- parts

    /** The most urgent one, as in {@link PaymentSearch}. */
    static PaymentStatus status(Payment payment, List<PaymentMeans> means) {
        if (payment.getCancelledAt() != null) {
            return PaymentStatus.CANCELLED;
        }
        Set<Status> found = means.stream().map(PaymentMeans::getStatus).collect(Collectors.toCollection(HashSet::new));
        return found.contains(Status.REJECTED)
                ? PaymentStatus.MEANS_REJECTED
                : found.contains(Status.RETURNED)
                        ? PaymentStatus.MEANS_RETURNED
                        : found.contains(Status.RECEIVED) ? PaymentStatus.TO_CASH : PaymentStatus.CASHED;
    }

    private static com.myschool.api.model.PaymentMeans means(
            Payment payment,
            PaymentMeans item,
            List<Line> lines,
            BigDecimal credit,
            Map<UUID, CreditUse> uses,
            Map<UUID, AccountStudent> students,
            Function<UUID, MoneyPerson> people,
            Rights rights) {
        // what it pays, or what it paid until it stopped counting; never the lines of an older rejection, put back
        // since
        List<Line> shown = lines.stream()
                .filter(line -> line.live()
                        || MoneyReader.stoppedBy(line, item)
                        || payment.getCancelledAt() != null && "PAYMENT_CANCELLED".equals(line.releaseReason()))
                .toList();
        Map<UUID, List<Line>> byUse = shown.stream()
                .filter(line -> line.creditUseId() != null)
                .collect(Collectors.groupingBy(Line::creditUseId));
        return new com.myschool.api.model.PaymentMeans()
                .id(item.getId())
                .method(PaymentMethod.fromValue(item.getMethod().name()))
                .amount(FeePlanViews.money(item.getAmount()))
                .bank(item.getBank())
                .number(item.getNumber())
                .date(item.getMeansDate())
                .holderName(item.getHolderName())
                .status(
                        item.getStatus() == null
                                ? null
                                : PaymentMeansStatus.fromValue(item.getStatus().name()))
                .statusDate(item.getStatusDate())
                .depositedOn(item.getDepositedOn())
                .rejectionReason(
                        item.getRejectionReason() == null
                                ? null
                                : ChequeRejectionReason.fromValue(
                                        item.getRejectionReason().name()))
                .returnReason(item.getReturnReason())
                .lines(shown.stream()
                        .filter(line -> line.creditUseId() == null)
                        .map(line -> line(line, students))
                        .toList())
                .creditUses(byUse.keySet().stream()
                        .map(uses::get)
                        .sorted(Comparator.comparing(CreditUse::getRecordedAt).thenComparing(CreditUse::getId))
                        .map(use -> new PaymentCreditUse()
                                .id(use.getId())
                                .usedAt(offset(use.getRecordedAt()))
                                .usedBy(people.apply(use.getCreatedBy()))
                                .canUndo(rights.manage() && rights.liveUses().contains(use.getId()))
                                .lines(byUse.get(use.getId()).stream()
                                        .map(line -> line(line, students))
                                        .toList()))
                        .toList())
                .credit(FeePlanViews.money(credit))
                .allowedActions(actions(payment, item, rights.manage(), rights.cashCheques()));
    }

    private static PaymentLine line(Line line, Map<UUID, AccountStudent> students) {
        return new PaymentLine()
                .installmentId(line.installmentId())
                .student(students.get(line.studentId()))
                .feeNameFr(line.feeNameFr())
                .feeNameAr(line.feeNameAr())
                .periodKey(line.periodKey())
                .dueDate(line.dueDate())
                .installmentAmount(FeePlanViews.money(line.installmentAmount()))
                .amount(FeePlanViews.money(line.amount()))
                .live(line.live());
    }

    private static @Nullable MoneyCancellation cancellation(Payment payment, Function<UUID, MoneyPerson> people) {
        return payment.getCancelledAt() == null
                ? null
                : new MoneyCancellation()
                        .cancelledAt(offset(payment.getCancelledAt()))
                        .cancelledBy(people.apply(payment.getCancelledBy()))
                        .reason(payment.getCancelReason())
                        .samePerson(payment.getCancelledBy().equals(payment.getRecordedBy()));
    }

    /**
     * From the finance tables, most recent first.
     */
    private static List<PaymentHistoryItem> history(
            Payment payment,
            List<PaymentMeans> means,
            List<Line> lines,
            Map<UUID, CreditUse> uses,
            List<PaymentMeansStatusChange> changes,
            List<PaymentMeansDeposit> marks,
            List<Refund> refunds,
            Function<UUID, MoneyPerson> people) {
        List<PaymentHistoryItem> items = new ArrayList<>();
        items.add(item(PaymentHistoryType.RECORDED, payment.getRecordedAt(), people.apply(payment.getRecordedBy()))
                .amount(FeePlanViews.money(payment.getTotal())));
        for (CreditUse use : uses.values()) {
            List<Line> all = lines.stream()
                    .filter(line -> use.getId().equals(line.creditUseId()))
                    .toList();
            // later lines hold the rest of a released one, or come with a status put back
            Instant first = all.stream()
                    .map(Line::createdAt)
                    .min(Comparator.naturalOrder())
                    .orElseThrow();
            items.add(item(PaymentHistoryType.CREDIT_USED, use.getRecordedAt(), people.apply(use.getCreatedBy()))
                    .amount(FeePlanViews.money(FamilyMoney.sum(
                            all.stream().filter(line -> line.createdAt().equals(first)), Line::amount))));
            BigDecimal undone = FamilyMoney.sum(
                    all.stream().filter(line -> "CREDIT_USE_UNDONE".equals(line.releaseReason())), Line::amount);
            if (undone.signum() > 0) {
                items.add(item(PaymentHistoryType.CREDIT_USE_UNDONE, use.getUndoneAt(), people.apply(use.getUndoneBy()))
                        .amount(FeePlanViews.money(undone)));
            }
        }
        // an installment released or corrected: what left it, less the lines that hold the rest
        Map<Instant, List<Line>> released = lines.stream()
                .filter(line -> InstallmentMoney.RELEASED.equals(line.releaseReason())
                        || InstallmentMoney.CORRECTED.equals(line.releaseReason()))
                .collect(Collectors.groupingBy(Line::releasedAt));
        released.forEach((at, gone) -> {
            Set<UUID> ids = gone.stream().map(Line::id).collect(Collectors.toSet());
            BigDecimal rest = FamilyMoney.sum(
                    lines.stream().filter(line -> line.replacesId() != null && ids.contains(line.replacesId())),
                    Line::amount);
            items.add(item(
                            PaymentHistoryType.INSTALLMENT_RELEASED,
                            at,
                            people.apply(gone.getFirst().releasedBy()))
                    .amount(FeePlanViews.money(
                            FamilyMoney.sum(gone.stream(), Line::amount).subtract(rest))));
        });
        Map<UUID, BigDecimal> amounts =
                means.stream().collect(Collectors.toMap(PaymentMeans::getId, PaymentMeans::getAmount));
        for (PaymentMeansStatusChange change : changes) {
            items.add(item(type(change.getToStatus()), change.getChangedAt(), people.apply(change.getCreatedBy()))
                    .paymentMeansId(change.getPaymentMeansId())
                    .date(change.getToStatus() == Status.RECEIVED ? null : change.getEffectiveDate())
                    .amount(FeePlanViews.money(amounts.get(change.getPaymentMeansId())))
                    .rejectionReason(
                            change.getRejectionReason() == null
                                    ? null
                                    : ChequeRejectionReason.fromValue(
                                            change.getRejectionReason().name()))
                    .reason(change.getReturnReason()));
        }
        for (PaymentMeansDeposit mark : marks) {
            items.add(item(
                            mark.getDepositedOn() == null
                                    ? PaymentHistoryType.CHEQUE_DEPOSIT_REMOVED
                                    : PaymentHistoryType.CHEQUE_DEPOSITED,
                            mark.getChangedAt(),
                            people.apply(mark.getCreatedBy()))
                    .paymentMeansId(mark.getPaymentMeansId())
                    .date(mark.getDepositedOn())
                    .amount(FeePlanViews.money(amounts.get(mark.getPaymentMeansId()))));
        }
        for (Refund refund : refunds) {
            items.add(item(PaymentHistoryType.REFUNDED, refund.getRecordedAt(), people.apply(refund.getCreatedBy()))
                    .date(refund.getRefundDate())
                    .amount(FeePlanViews.money(refund.getAmount()))
                    .reason(refund.getReason()));
            if (refund.getCancelledAt() != null) {
                items.add(item(
                                PaymentHistoryType.REFUND_CANCELLED,
                                refund.getCancelledAt(),
                                people.apply(refund.getCancelledBy()))
                        .amount(FeePlanViews.money(refund.getAmount()))
                        .reason(refund.getCancelReason()));
            }
        }
        if (payment.getCancelledAt() != null) {
            items.add(
                    item(PaymentHistoryType.CANCELLED, payment.getCancelledAt(), people.apply(payment.getCancelledBy()))
                            .reason(payment.getCancelReason()));
        }
        items.sort(Comparator.comparing(PaymentHistoryItem::getAt));
        return items.reversed();
    }

    private static PaymentHistoryItem item(PaymentHistoryType type, Instant at, MoneyPerson by) {
        return new PaymentHistoryItem().type(type).at(offset(at)).by(by);
    }

    private static PaymentHistoryType type(Status to) {
        return switch (to) {
            case CLEARED -> PaymentHistoryType.CHEQUE_CLEARED;
            case REJECTED -> PaymentHistoryType.CHEQUE_REJECTED;
            case RETURNED -> PaymentHistoryType.CHEQUE_RETURNED;
            case RECEIVED -> PaymentHistoryType.CHEQUE_PUT_BACK;
        };
    }

    // ------------------------------------------------------------------------------------- lists

    /** Without {@code page}. */
    PaymentPage page(UUID establishmentId, Hits hits) {
        List<UUID> ids =
                hits.content().stream().map(PaymentSearch.Hit::paymentId).toList();
        Map<UUID, Payment> payments =
                paymentRepository.findAllById(ids).stream().collect(Collectors.toMap(Payment::getId, item -> item));
        Map<UUID, Receipt> receipts = receiptRepository.findByPaymentIdIn(ids).stream()
                .collect(Collectors.toMap(Receipt::getPaymentId, item -> item));
        Map<UUID, Map<PaymentMeans.Method, Integer>> methods = search.methods(ids);
        Map<UUID, AccountFamily> families = accountViews.families(accounts.load(
                        establishmentId,
                        payments.values().stream()
                                .map(Payment::getFamilyId)
                                .distinct()
                                .toList())
                .values());
        Set<UUID> recorders = search.people(establishmentId);
        Function<UUID, MoneyPerson> people = accountViews.people(recorders);
        return new PaymentPage()
                .content(hits.content().stream()
                        .map(hit -> {
                            Payment payment = payments.get(hit.paymentId());
                            return new PaymentListItem()
                                    .id(payment.getId())
                                    .paymentDate(payment.getPaymentDate())
                                    .recordedAt(offset(payment.getRecordedAt()))
                                    .receipt(number(receipts.get(payment.getId())))
                                    .family(families.get(payment.getFamilyId()))
                                    .methods(methods.get(payment.getId()).entrySet().stream()
                                            .map(entry -> new PaymentMethodCount()
                                                    .method(PaymentMethod.fromValue(
                                                            entry.getKey().name()))
                                                    .count(entry.getValue()))
                                            .toList())
                                    .status(PaymentStatus.fromValue(hit.status()))
                                    .recordedBy(people.apply(payment.getRecordedBy()))
                                    .total(FeePlanViews.money(payment.getTotal()));
                        })
                        .toList())
                .people(AccountViews.sorted(recorders.stream().map(people)));
    }

    /** AC-14: the payment that looks the same. */
    PossibleDuplicatePayment duplicate(PossibleDuplicateReason reason, Payment payment) {
        UUID familyId = payment.getFamilyId();
        return new PossibleDuplicatePayment()
                .reason(reason)
                .paymentId(payment.getId())
                .receipt(number(
                        receiptRepository.findByPaymentId(payment.getId()).orElseThrow()))
                .family(accountViews.family(accounts.load(payment.getEstablishmentId(), List.of(familyId))
                        .get(familyId)))
                .total(FeePlanViews.money(payment.getTotal()))
                .recordedAt(offset(payment.getRecordedAt()))
                .recordedBy(
                        accountViews.people(List.of(payment.getRecordedBy())).apply(payment.getRecordedBy()));
    }

    static ReceiptRef number(Receipt receipt) {
        return new ReceiptRef().academicYearLabel(receipt.getYearLabel()).number(receipt.getNumber());
    }

    static OffsetDateTime offset(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
