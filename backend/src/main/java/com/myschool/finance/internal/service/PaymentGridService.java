package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.OpeningPayment;
import com.myschool.api.model.PaymentGrid;
import com.myschool.api.model.PaymentGridClass;
import com.myschool.api.model.PaymentGridClick;
import com.myschool.api.model.PaymentGridClickRequest;
import com.myschool.api.model.PaymentGridMonth;
import com.myschool.api.model.PaymentGridPayment;
import com.myschool.api.model.PaymentGridTotals;
import com.myschool.api.model.PaymentLine;
import com.myschool.api.model.PaymentMeans;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.finance.internal.domain.ReceiptRepository;
import com.myschool.finance.internal.service.PaymentGridRows.Row;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Collection;
import java.util.Comparator;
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
import org.springframework.stereotype.Service;

/**
 * The payment table of a class or a level (F-106 AC-45 to AC-61): a view of the amounts of F-105, never a second debt.
 * The totals are a separate operation, for the OWNER (AC-31).
 */
@Service
@RequiredArgsConstructor
public class PaymentGridService {

    private final PaymentGridRows rows;
    private final PaymentService payments;
    private final PaymentViews paymentViews;
    private final PaymentClicks clicks;
    private final PaymentDates dates;
    private final AccountViews accountViews;
    private final AllocationStore allocations;
    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final ReceiptRepository receiptRepository;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final AcademicStructureApi academic;
    private final EstablishmentAccess access;
    private final Transactions transactions;

    // ------------------------------------------------------------------------------------- table

    public PaymentGrid grid(
            UUID establishmentId, UUID academicYearId, @Nullable UUID offeredLevelId, @Nullable UUID schoolClassId) {
        return transactions.readOnly(() -> {
            AcademicYearRef year = plans.requireYear(establishmentId, academicYearId);
            List<Row> found = find(year, offeredLevelId, schoolClassId);
            Set<UUID> used = found.stream()
                    .map(row -> row.student().schoolClassId())
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            Map<UUID, OfferedLevelRef> levels = academic.offeredLevels(academicYearId).stream()
                    .collect(Collectors.toMap(OfferedLevelRef::id, Function.identity()));
            return new PaymentGrid()
                    .academicYearId(academicYearId)
                    .academicYearLabel(year.label())
                    .closed(planViews.closed(year))
                    .months(months(found))
                    .currentMonth(FeePlanViews.month(planViews.today()))
                    .earliestPaymentDate(dates.earliest(establishmentId))
                    .classes(rows.classes(academicYearId).stream()
                            .filter(item -> used.contains(item.id()))
                            .map(item -> schoolClass(item, levels))
                            .toList())
                    .students(found.stream().map(rows::view).toList());
        });
    }

    private List<Row> find(AcademicYearRef year, @Nullable UUID offeredLevelId, @Nullable UUID schoolClassId) {
        if (offeredLevelId == null && schoolClassId == null) {
            throw new FieldValidationException("offeredLevelId", ProblemCodes.VALIDATION_REQUIRED);
        }
        rows.requirePlaces(year.id(), offeredLevelId, schoolClassId);
        return rows.of(year, offeredLevelId, schoolClassId);
    }

    private static PaymentGridClass schoolClass(ClassRef item, Map<UUID, OfferedLevelRef> levels) {
        return new PaymentGridClass()
                .id(item.id())
                .name(item.name())
                .levelShortCode(levels.get(item.offeredLevelId()).shortCode());
    }

    /** From the first month charged to someone to the last one, without a gap. */
    private static List<String> months(List<Row> found) {
        List<YearMonth> charged = found.stream()
                .flatMap(row -> row.months().keySet().stream())
                .distinct()
                .map(YearMonth::parse)
                .sorted()
                .toList();
        return charged.isEmpty()
                ? List.of()
                : Stream.iterate(
                                charged.getFirst(),
                                month -> !month.isAfter(charged.getLast()),
                                month -> month.plusMonths(1))
                        .map(YearMonth::toString)
                        .toList();
    }

    /** AC-29: of the same students; late also from earlier years, to come and covered of this year. */
    public PaymentGridTotals totals(
            UUID establishmentId, UUID academicYearId, @Nullable UUID offeredLevelId, @Nullable UUID schoolClassId) {
        return transactions.readOnly(() -> {
            AcademicYearRef year = plans.requireYear(establishmentId, academicYearId);
            List<Row> found = find(year, offeredLevelId, schoolClassId);
            LocalDate today = planViews.today();
            return new PaymentGridTotals()
                    .late(FeePlanViews.money(FamilyMoney.sum(found.stream(), row -> row.late(today))))
                    .lateStudents((int) found.stream()
                            .filter(row -> row.late(today).signum() > 0)
                            .count())
                    .toCome(FeePlanViews.money(FamilyMoney.sum(
                            found.stream().flatMap(Row::ofYear).filter(row -> !MonthSums.late(row, today)),
                            AccountRow::left)))
                    .covered(FeePlanViews.money(
                            FamilyMoney.sum(found.stream().flatMap(Row::ofYear), AccountRow::covered)));
        });
    }

    // ------------------------------------------------------------------------------------- one box

    /** AC-49, AC-51. */
    public PaymentGridMonth month(UUID establishmentId, UUID academicYearId, UUID studentId, String month) {
        return transactions.readOnly(() -> {
            Row row = rows.one(plans.requireYear(establishmentId, academicYearId), studentId);
            List<AccountRow> items = row.box(month);
            LocalDate today = planViews.today();
            return new PaymentGridMonth()
                    .student(accountViews.student(row.child()))
                    .familyId(row.child().familyId())
                    .cell(rows.cell(month, items))
                    .installments(items.stream()
                            .map(item -> AccountViews.installment(item, today))
                            .toList())
                    .payments(paymentsOn(
                            establishmentId, items.stream().map(AccountRow::id).collect(Collectors.toSet())))
                    .openingPayment(openingOn(items.stream().map(AccountRow::id).collect(Collectors.toSet())));
        });
    }

    /** A few payments at most: each is read as on its own page, so that both say the same. */
    private List<PaymentGridPayment> paymentsOn(UUID establishmentId, Set<UUID> installmentIds) {
        boolean manage = access.can(establishmentId, "OWNER", "DIRECTOR");
        return running(allocations.meansOn(installmentIds), Payment.Origin.RECEIVED)
                .flatMap(payment -> {
                    com.myschool.api.model.Payment view = paymentViews.payment(payment);
                    Receipt receipt =
                            receiptRepository.findByPaymentId(payment.getId()).orElseThrow();
                    return view.getMeans().stream()
                            .filter(means -> lines(means).anyMatch(line -> on(line, installmentIds)))
                            .map(means -> new PaymentGridPayment()
                                    .paymentId(payment.getId())
                                    .paymentVersion(payment.getVersion())
                                    .receipt(PaymentViews.number(receipt))
                                    .paymentDate(payment.getPaymentDate())
                                    .recordedBy(view.getRecordedBy())
                                    .means(means)
                                    .amountHere(FeePlanViews.money(FamilyMoney.sum(
                                            lines(means)
                                                    .filter(line -> on(line, installmentIds))
                                                    .filter(PaymentLine::getLive),
                                            line -> new BigDecimal(line.getAmount()))))
                                    .onlyThisMonth(onlyHere(view, installmentIds))
                                    .undoUntil(
                                            clicks.undoableByCaller(payment, receipt)
                                                    ? PaymentViews.offset(PaymentClicks.undoUntil(payment))
                                                    : null)
                                    .canCancel(manage));
                })
                .toList();
    }

    /** Money paid before MySchool: no receipt and no method to show (F-110 AC-11). */
    private @Nullable OpeningPayment openingOn(Set<UUID> installmentIds) {
        List<AllocationStore.Line> here = allocations.ofMeans(allocations.meansOn(installmentIds)).stream()
                .filter(line -> line.live() && installmentIds.contains(line.installmentId()))
                .toList();
        List<Payment> opening = running(
                        here.stream().map(AllocationStore.Line::meansId).collect(Collectors.toSet()),
                        Payment.Origin.OPENING)
                .toList();
        if (opening.isEmpty()) {
            return null;
        }
        Set<UUID> payments = opening.stream().map(Payment::getId).collect(Collectors.toSet());
        Set<UUID> means =
                meansRepository
                        .findAllById(
                                here.stream().map(AllocationStore.Line::meansId).toList())
                        .stream()
                        .filter(item -> payments.contains(item.getPaymentId()))
                        .map(com.myschool.finance.internal.domain.PaymentMeans::getId)
                        .collect(Collectors.toSet());
        // one, except when the credit of a brother or a sister pays here too: then the last one entered
        Payment last = opening.getLast();
        return new OpeningPayment()
                .amountHere(FeePlanViews.money(FamilyMoney.sum(
                        here.stream().filter(line -> means.contains(line.meansId())), AllocationStore.Line::amount)))
                .recordedAt(PaymentViews.offset(last.getRecordedAt()))
                .recordedBy(accountViews.people(List.of(last.getRecordedBy())).apply(last.getRecordedBy()));
    }

    /** The payments of these means, not cancelled, oldest first. */
    private Stream<Payment> running(Collection<UUID> meansIds, Payment.Origin origin) {
        return paymentRepository
                .findAllById(meansRepository.findAllById(meansIds).stream()
                        .map(com.myschool.finance.internal.domain.PaymentMeans::getPaymentId)
                        .distinct()
                        .toList())
                .stream()
                .filter(payment -> payment.getOrigin() == origin && payment.getCancelledAt() == null)
                .sorted(Comparator.comparing(Payment::getRecordedAt).thenComparing(Payment::getId));
    }

    /** With the credit used later. */
    private static Stream<PaymentLine> lines(PaymentMeans means) {
        return Stream.concat(
                means.getLines().stream(), means.getCreditUses().stream().flatMap(use -> use.getLines().stream()));
    }

    private static boolean on(PaymentLine line, Set<UUID> installmentIds) {
        return line.getInstallmentId() != null && installmentIds.contains(line.getInstallmentId());
    }

    /** AC-53: one means, nothing on another month or child, and no credit. */
    private static boolean onlyHere(com.myschool.api.model.Payment payment, Set<UUID> installmentIds) {
        return payment.getMeans().size() == 1
                && new BigDecimal(payment.getCredit()).signum() == 0
                && payment.getRefunds().isEmpty()
                && lines(payment.getMeans().getFirst()).allMatch(line -> on(line, installmentIds));
    }

    // ------------------------------------------------------------------------------------- one click

    /** AC-47, AC-54, AC-55. */
    public PaymentGridClick pay(
            UUID establishmentId, UUID academicYearId, UUID studentId, String month, PaymentGridClickRequest request) {
        if (PaymentGridRows.BEFORE.equals(month)) {
            throw new FieldValidationException("month", ProblemCodes.VALIDATION_INVALID);
        }
        return payments.recordClick(
                establishmentId, new PaymentService.Click(academicYearId, studentId, month, request), payment -> {
                    AcademicYearRef year = plans.requireYear(establishmentId, academicYearId);
                    return new PaymentGridClick()
                            .paymentId(payment.getId())
                            .paymentVersion(payment.getVersion())
                            .receipt(PaymentViews.number(receiptRepository
                                    .findByPaymentId(payment.getId())
                                    .orElseThrow()))
                            .amount(FeePlanViews.money(payment.getTotal()))
                            .undoUntil(PaymentViews.offset(PaymentClicks.undoUntil(payment)))
                            .row(rows.view(rows.one(year, studentId)));
                });
    }
}
