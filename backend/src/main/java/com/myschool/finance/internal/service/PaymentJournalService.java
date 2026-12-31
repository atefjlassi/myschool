package com.myschool.finance.internal.service;

import com.myschool.api.model.AccountFamily;
import com.myschool.api.model.CashDesk;
import com.myschool.api.model.CashDeskAmount;
import com.myschool.api.model.CashDeskMovement;
import com.myschool.api.model.CashDeskMovementType;
import com.myschool.api.model.CashDeskNet;
import com.myschool.api.model.CashDeskPayment;
import com.myschool.api.model.CashDeskPerson;
import com.myschool.api.model.MoneyPerson;
import com.myschool.api.model.PaymentMethod;
import com.myschool.api.model.PaymentReversal;
import com.myschool.api.model.PaymentReversalPage;
import com.myschool.api.model.PaymentReversalType;
import com.myschool.api.model.RefundMethod;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentJournal;
import com.myschool.finance.internal.domain.PaymentJournal.Filter;
import com.myschool.finance.internal.domain.PaymentJournal.Movement;
import com.myschool.finance.internal.domain.PaymentJournal.MovementType;
import com.myschool.finance.internal.domain.PaymentJournal.Received;
import com.myschool.finance.internal.domain.PaymentJournal.Reversal;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.finance.internal.domain.ReceiptRepository;
import com.myschool.finance.internal.domain.Refund;
import com.myschool.finance.internal.domain.RefundRepository;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/** Cancellations and refunds (F-105 AC-40), and the cash desk of a day (AC-53..AC-56). Read only. */
@Service
@RequiredArgsConstructor
public class PaymentJournalService {

    /** Who sees everyone's money; SECRETARY sees their own. */
    private static final String[] SEE_ALL = {"OWNER", "DIRECTOR", "ACCOUNTANT"};

    private final PaymentJournal journal;
    private final PaymentTexts texts;
    private final FamilyAccounts accounts;
    private final AccountViews accountViews;
    private final PaymentRepository payments;
    private final ReceiptRepository receipts;
    private final RefundRepository refunds;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final EstablishmentAccess access;
    private final TenantContext tenantContext;
    private final Transactions transactions;

    // ------------------------------------------------------------------------------------- cancellations and refunds

    /** Filters of the list; null = not used. */
    public record Criteria(
            @Nullable String q,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            @Nullable UUID person,
            @Nullable UUID family) {}

    public PaymentReversalPage reversals(UUID establishmentId, Criteria criteria, int page, int size) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            var found = journal.reversals(
                    establishmentId,
                    new Filter(
                            texts.of(establishmentId, criteria.q()),
                            criteria.from(),
                            criteria.to(),
                            criteria.person(),
                            criteria.family()),
                    page,
                    size);
            List<UUID> paymentIds =
                    found.content().stream().map(Reversal::paymentId).distinct().toList();
            Map<UUID, Payment> byId = payments(paymentIds);
            Map<UUID, Receipt> numbers = numbers(paymentIds);
            Map<UUID, Refund> refundsById = refunds
                    .findAllById(found.content().stream()
                            .map(Reversal::refundId)
                            .filter(Objects::nonNull)
                            .toList())
                    .stream()
                    .collect(Collectors.toMap(Refund::getId, Function.identity()));
            Map<UUID, AccountFamily> families =
                    families(establishmentId, byId.values().stream().map(Payment::getFamilyId));
            Collection<UUID> who = journal.reversalPeople(establishmentId);
            Function<UUID, MoneyPerson> people = accountViews.people(
                    Stream.concat(who.stream(), byId.values().stream().map(Payment::getRecordedBy))
                            .toList());
            return new PaymentReversalPage()
                    .content(found.content().stream()
                            .map(item -> {
                                Payment payment = byId.get(item.paymentId());
                                PaymentReversal view = item.refundId() == null
                                        ? cancelled(payment, numbers.get(payment.getId()), people)
                                        : refunded(refundsById.get(item.refundId()), people)
                                                .fromOpeningBalance(payment.getOrigin() == Payment.Origin.OPENING);
                                return view.paymentId(payment.getId()).family(families.get(payment.getFamilyId()));
                            })
                            .toList())
                    .page(FamilyAccountService.metadata(page, size, found.total()))
                    .people(AccountViews.sorted(who.stream().map(people)));
        });
    }

    private static PaymentReversal cancelled(Payment payment, Receipt receipt, Function<UUID, MoneyPerson> people) {
        return new PaymentReversal()
                .type(PaymentReversalType.CANCELLED_PAYMENT)
                .at(PaymentViews.offset(payment.getCancelledAt()))
                .by(people.apply(payment.getCancelledBy()))
                .receipt(PaymentViews.number(receipt))
                .amount(FeePlanViews.money(payment.getTotal()))
                .reason(payment.getCancelReason())
                .recordedBy(people.apply(payment.getRecordedBy()))
                .samePerson(payment.getCancelledBy().equals(payment.getRecordedBy()))
                .refundCancelled(false);
    }

    private static PaymentReversal refunded(Refund refund, Function<UUID, MoneyPerson> people) {
        return new PaymentReversal()
                .type(PaymentReversalType.REFUND)
                .refundId(refund.getId())
                .refundVersion(refund.getVersion())
                .at(PaymentViews.offset(refund.getRecordedAt()))
                .by(people.apply(refund.getCreatedBy()))
                .method(RefundMethod.fromValue(refund.getMethod().name()))
                .amount(FeePlanViews.money(refund.getAmount()))
                .reason(refund.getReason())
                .samePerson(false)
                .refundCancelled(refund.getCancelledAt() != null);
    }

    // ------------------------------------------------------------------------------------- cash desk

    /** @param asked null = today, in Tunisia */
    public CashDesk cashDesk(UUID establishmentId, @Nullable LocalDate asked) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            LocalDate day = asked == null ? planViews.today() : asked;
            if (day.isAfter(planViews.today())) {
                throw new FieldValidationException("day", ProblemCodes.VALIDATION_INVALID);
            }
            boolean ownOnly = !access.can(establishmentId, SEE_ALL);
            UUID recordedBy = ownOnly ? tenantContext.currentUserId().orElseThrow() : null;
            List<UUID> ids = journal.recorded(establishmentId, day, recordedBy);
            List<Received> received = journal.received(establishmentId, day, recordedBy);
            List<Movement> movements = journal.movements(establishmentId, day, recordedBy);
            Map<UUID, Payment> byId = payments(ids);
            Map<UUID, Receipt> numbers = numbers(ids);
            Map<UUID, AccountFamily> families = families(
                    establishmentId,
                    Stream.concat(
                            byId.values().stream().map(Payment::getFamilyId),
                            movements.stream().map(Movement::familyId)));
            Function<UUID, MoneyPerson> people = accountViews.people(Stream.concat(
                            received.stream().map(Received::userId),
                            movements.stream().map(Movement::userId))
                    .collect(Collectors.toCollection(ArrayList::new)));
            Map<UUID, List<Received>> byPerson = received.stream().collect(Collectors.groupingBy(Received::userId));
            return new CashDesk()
                    .day(day)
                    .ownOnly(ownOnly)
                    .cash(net(received, movements, ownOnly))
                    .people(AccountViews.sorted(byPerson.keySet().stream().map(people)).stream()
                            .map(person -> new CashDeskPerson()
                                    .person(person)
                                    .amounts(amounts(byPerson.get(person.getUserId())))
                                    .total(total(byPerson.get(person.getUserId()))))
                            .toList())
                    .totals(amounts(received))
                    .total(total(received))
                    .payments(ids.stream()
                            .map(byId::get)
                            .map(payment -> new CashDeskPayment()
                                    .id(payment.getId())
                                    .recordedAt(PaymentViews.offset(payment.getRecordedAt()))
                                    .paymentDate(payment.getPaymentDate())
                                    .receipt(PaymentViews.number(numbers.get(payment.getId())))
                                    .family(families.get(payment.getFamilyId()))
                                    .recordedBy(people.apply(payment.getRecordedBy()))
                                    .total(FeePlanViews.money(payment.getTotal()))
                                    .cancelledAt(
                                            payment.getCancelledAt() == null
                                                    ? null
                                                    : PaymentViews.offset(payment.getCancelledAt())))
                            .toList())
                    .movements(movements.stream()
                            .map(item -> movement(item, families, people).fromOpeningBalance(item.fromOpening()))
                            .toList());
        });
    }

    /** AC-55: received, less refunded, less cancelled on that day; a cash refund cancelled that day comes back. */
    private static CashDeskNet net(List<Received> received, List<Movement> movements, boolean ownOnly) {
        BigDecimal in =
                FamilyMoney.sum(received.stream().filter(item -> item.method() == Method.CASH), Received::amount);
        BigDecimal cancelled = cash(movements, MovementType.PAYMENT_CANCELLED);
        BigDecimal refunded =
                cash(movements, MovementType.REFUND).subtract(cash(movements, MovementType.REFUND_CANCELLED));
        return new CashDeskNet()
                .received(FeePlanViews.money(in))
                .refunded(ownOnly ? null : FeePlanViews.money(refunded))
                .cancelled(FeePlanViews.money(cancelled))
                .net(FeePlanViews.money(in.subtract(refunded).subtract(cancelled)));
    }

    private static BigDecimal cash(List<Movement> movements, MovementType type) {
        return FamilyMoney.sum(movements.stream().filter(item -> item.type() == type), Movement::cash);
    }

    private static CashDeskMovement movement(
            Movement item, Map<UUID, AccountFamily> families, Function<UUID, MoneyPerson> people) {
        return new CashDeskMovement()
                .type(CashDeskMovementType.fromValue(item.type().name()))
                .at(PaymentViews.offset(item.at()))
                .by(people.apply(item.userId()))
                .paymentId(item.paymentId())
                .family(families.get(item.familyId()))
                .paymentRecordedAt(
                        item.paymentRecordedAt() == null ? null : PaymentViews.offset(item.paymentRecordedAt()))
                .method(
                        item.method() == null
                                ? null
                                : RefundMethod.fromValue(item.method().name()))
                .amount(FeePlanViews.money(
                        item.type() == MovementType.REFUND_CANCELLED
                                ? item.amount()
                                : item.amount().negate()));
    }

    /** In the order of the methods; those without an amount are left out. */
    private static List<CashDeskAmount> amounts(List<Received> received) {
        return Arrays.stream(Method.values())
                .filter(method -> received.stream().anyMatch(item -> item.method() == method))
                .map(method -> new CashDeskAmount()
                        .method(PaymentMethod.fromValue(method.name()))
                        .amount(FeePlanViews.money(FamilyMoney.sum(
                                received.stream().filter(item -> item.method() == method), Received::amount))))
                .toList();
    }

    private static String total(List<Received> received) {
        return FeePlanViews.money(FamilyMoney.sum(received.stream(), Received::amount));
    }

    // ------------------------------------------------------------------------------------- rows

    private Map<UUID, Payment> payments(Collection<UUID> ids) {
        return payments.findAllById(ids).stream().collect(Collectors.toMap(Payment::getId, Function.identity()));
    }

    private Map<UUID, Receipt> numbers(Collection<UUID> paymentIds) {
        return receipts.findByPaymentIdIn(paymentIds).stream()
                .collect(Collectors.toMap(Receipt::getPaymentId, Function.identity()));
    }

    private Map<UUID, AccountFamily> families(UUID establishmentId, Stream<UUID> familyIds) {
        return accountViews.families(
                accounts.load(establishmentId, familyIds.distinct().toList()).values());
    }
}
