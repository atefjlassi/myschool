package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.PAYMENT_RECORDED;
import static com.myschool.finance.FinanceAuditActions.TARGET_PAYMENT;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;

import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.PaymentGridClickRequest;
import com.myschool.api.model.PaymentPage;
import com.myschool.api.model.PaymentRequest;
import com.myschool.api.model.PaymentStatus;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.NewLine;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.PaymentSearch;
import com.myschool.finance.internal.domain.PaymentSearch.Filter;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.finance.internal.domain.ReceiptNumbers;
import com.myschool.finance.internal.domain.ReceiptRepository;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.finance.internal.service.PaymentRules.Means;
import com.myschool.finance.internal.service.SharingChecks.Locked;
import com.myschool.finance.internal.service.SharingChecks.Typed;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.finance.internal.service.SharingPlanner.Money;
import com.myschool.finance.internal.service.SharingPlanner.Share;
import com.myschool.identity.StaffDirectory;
import com.myschool.identity.StaffMember;
import com.myschool.platform.DocumentHeader;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilyGuardian;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Records what a family gives, with its receipt, and shows it (F-105 AC-1..AC-15, AC-40..AC-43). */
@Service
@RequiredArgsConstructor
public class PaymentService {

    private final FamilyAccounts accounts;
    private final SharingChecks checks;
    private final PaymentDates dates;
    private final PaymentViews views;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final ReceiptRepository receiptRepository;
    private final ReceiptNumbers numbers;
    private final PaymentSearch search;
    private final AllocationStore allocations;
    private final PaymentTexts texts;
    private final EstablishmentApi establishmentApi;
    private final StaffDirectory staffDirectory;
    private final StudentFeeEngine engine;
    private final StudentApi studentApi;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;
    private final Clock clock;

    // ------------------------------------------------------------------------------------- record

    /**
     * One payment, its means, its lines and its receipt, all or none (AC-41). Lock order: money of the family,
     * students, plans (shared), installments, receipt counter (last, until the commit).
     */
    public com.myschool.api.model.Payment record(UUID establishmentId, PaymentRequest request) {
        UUID familyId = request.getFamilyId();
        AuditEntry entry = AuditEntry.builder(PAYMENT_RECORDED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_PAYMENT, null)
                .context(TARGET_FAMILY, familyId)
                .build();
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    List<Means> means = PaymentRules.means(request.getMeans());
                    BigDecimal total = FamilyMoney.sum(means.stream(), Means::amount);
                    List<Typed> sharing = PaymentRules.typed(request.getSharing());
                    SharingChecks.checkShape(sharing, total);
                    String hash = PaymentRules.hash(establishmentId, request);

                    allocations.lockMoneyOfFamily(establishmentId, familyId);
                    Optional<Payment> saved = paymentRepository.findByIdempotencyKey(request.getIdempotencyKey());
                    if (saved.isPresent()) {
                        // AC-13: sent again; the first answer may never have arrived
                        if (!saved.get().getRequestHash().equals(hash)) {
                            throw ApiProblemException.conflict(ProblemCodes.PAYMENT_KEY_REUSED);
                        }
                        return views.payment(saved.get());
                    }
                    Account account = accounts.require(establishmentId, familyId);
                    FamilyGuardian payer = payer(account, request.getPayerGuardianId());
                    LocalDate today = planViews.today();
                    requireDate(establishmentId, request.getPaymentDate(), today);
                    Locked locked = checks.lock(account, sharing);
                    if (!Boolean.TRUE.equals(request.getConfirmPossibleDuplicate())) {
                        checkDuplicate(establishmentId, familyId, means, total, request.getPaymentDate());
                    }
                    Payment payment = save(establishmentId, request, hash, false, locked, payer, means, total, today);
                    auditLog.record(entry.withTargetId(payment.getId()));
                    return views.payment(payment);
                }));
    }

    /** AC-11. */
    private void requireDate(UUID establishmentId, LocalDate date, LocalDate today) {
        if (date.isAfter(today) || date.isBefore(dates.earliest(establishmentId))) {
            throw new FieldValidationException("paymentDate", ProblemCodes.PAYMENT_DATE_NOT_ALLOWED);
        }
    }

    /**
     * One click in the payment table (F-106 AC-47).
     *
     * @param month {@code 2026-10}
     */
    record Click(UUID academicYearId, UUID studentId, String month, PaymentGridClickRequest request) {}

    /**
     * Everything left in one month of one student, in cash, paid by the primary guardian: the payment of {@link
     * #record}, with its locks, number and receipt. Only "same amount, same day" is not asked: two months of the same
     * price on one day are normal here (ADR-0027 point 2).
     *
     * @param answer in the transaction
     */
    <T> T recordClick(UUID establishmentId, Click click, Function<Payment, T> answer) {
        Optional<UUID> family = transactions.readOnly(() -> studentApi.children(List.of(click.studentId())).stream()
                .map(FamilyChild::familyId)
                .findFirst());
        AuditEntry template = AuditEntry.builder(PAYMENT_RECORDED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_PAYMENT, null)
                .build();
        AuditEntry entry =
                family.map(id -> template.withContext(TARGET_FAMILY, id)).orElse(template);
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    plans.requireYear(establishmentId, click.academicYearId());
                    UUID familyId = engine.student(click.studentId(), click.academicYearId())
                            .filter(student -> student.establishmentId().equals(establishmentId))
                            .flatMap(student -> family)
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STUDENT_NOT_FOUND));
                    PaymentGridClickRequest request = click.request();
                    String hash = PaymentRules.hash(establishmentId, click);

                    allocations.lockMoneyOfFamily(establishmentId, familyId);
                    Optional<Payment> saved = paymentRepository.findByIdempotencyKey(request.getIdempotencyKey());
                    if (saved.isPresent()) {
                        if (!saved.get().getRequestHash().equals(hash)) {
                            throw ApiProblemException.conflict(ProblemCodes.PAYMENT_KEY_REUSED);
                        }
                        if (saved.get().getCancelledAt() != null) {
                            // a lost answer, then an undo: this key never says "paid" again (AC-56)
                            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
                        }
                        return answer.apply(saved.get());
                    }
                    LocalDate today = planViews.today();
                    requireDate(establishmentId, request.getPaymentDate(), today);
                    Account account = accounts.require(establishmentId, familyId);
                    List<Typed> sharing = everythingLeft(account, click);
                    if (!account.money().credits().isEmpty()) {
                        // AC-54: credit is never used silently
                        throw ApiProblemException.conflict(ProblemCodes.PAYMENT_CREDIT_AVAILABLE);
                    }
                    FamilyGuardian payer = account.guardians().stream()
                            .filter(FamilyGuardian::primary)
                            .findFirst()
                            .orElseThrow(() -> ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT));
                    Locked locked = checks.lock(account, sharing);
                    // a fee added to the month meanwhile
                    everythingLeft(locked.account(), click);
                    BigDecimal total = FamilyMoney.sum(sharing.stream(), Typed::amount);
                    Payment payment = save(
                            establishmentId,
                            new PaymentRequest()
                                    .idempotencyKey(request.getIdempotencyKey())
                                    .familyId(familyId)
                                    .payerGuardianId(payer.id())
                                    .paymentDate(request.getPaymentDate()),
                            hash,
                            true,
                            locked,
                            payer,
                            List.of(new Means(PaymentMeans.Method.CASH, total, null, null, null, null)),
                            total,
                            today);
                    auditLog.record(entry.withTargetId(payment.getId()));
                    return answer.apply(payment);
                }));
    }

    /** {@code 409 resource.conflict} when it is not what the box showed, nothing left included (AC-55). */
    private static List<Typed> everythingLeft(Account account, Click click) {
        List<Typed> lines = account.money().open().stream()
                .filter(row -> row.installment().studentId().equals(click.studentId())
                        && row.year().id().equals(click.academicYearId())
                        && MonthSums.monthOf(row).equals(click.month()))
                .map(row -> new Typed(row.id(), row.left(), row.left()))
                .toList();
        BigDecimal shown = FeeAdjustmentService.money(click.request().getLeft());
        if (lines.isEmpty() || FamilyMoney.sum(lines.stream(), Typed::amount).compareTo(shown) != 0) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        return lines;
    }

    private static FamilyGuardian payer(Account account, UUID guardianId) {
        return account.guardians().stream()
                .filter(guardian -> guardian.id().equals(guardianId))
                .findFirst()
                .orElseThrow(() -> new FieldValidationException("payerGuardianId", ProblemCodes.VALIDATION_INVALID));
    }

    private Payment save(
            UUID establishmentId,
            PaymentRequest request,
            String hash,
            boolean oneClick,
            Locked locked,
            FamilyGuardian payer,
            List<Means> means,
            BigDecimal total,
            LocalDate today) {
        Map<UUID, AccountRow> rows = locked.account().money().byId();
        AcademicYearRef year = dates.receiptYear(establishmentId, today);
        UUID userId = tenantContext.currentUserId().orElseThrow();
        String content = content(establishmentId, request, locked, rows, payer, means, total, today, year, userId)
                .toJson();

        int number = numbers.next(establishmentId, year.id());
        // after the number, so that both follow the same order
        Instant recordedAt = clock.instant().truncatedTo(ChronoUnit.MICROS);
        if (!LocalDate.ofInstant(recordedAt, FeePlanViews.TUNIS).equals(today)) {
            // midnight passed while waiting: the day, the year of the number and the limits are read again
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        Payment payment = insert(Payment.builder()
                .establishmentId(establishmentId)
                .familyId(request.getFamilyId())
                .payerGuardianId(payer.id())
                .payerLastNameFr(payer.names().lastNameFr())
                .payerFirstNameFr(payer.names().firstNameFr())
                .payerLastNameAr(payer.names().lastNameAr())
                .payerFirstNameAr(payer.names().firstNameAr())
                .paymentDate(request.getPaymentDate())
                .total(total)
                .recordedAt(recordedAt)
                .recordedOn(today)
                .recordedBy(userId)
                .idempotencyKey(request.getIdempotencyKey())
                .requestHash(hash)
                .oneClick(oneClick)
                .build());
        List<PaymentMeans> savedMeans = new ArrayList<>();
        for (int i = 0; i < means.size(); i++) {
            Means item = means.get(i);
            savedMeans.add(PaymentMeans.builder()
                    .establishmentId(establishmentId)
                    .paymentId(payment.getId())
                    .lineNo((short) (i + 1))
                    .method(item.method())
                    .amount(item.amount())
                    .bank(item.bank())
                    .number(item.number())
                    .meansDate(item.date())
                    .holderName(item.holderName())
                    .status(item.method().hasStatus() ? PaymentMeans.Status.RECEIVED : null)
                    .build());
        }
        meansRepository.saveAllAndFlush(savedMeans);
        List<Share> shares = SharingPlanner.split(
                means.stream()
                        .map(item -> new Money(!item.method().hasStatus(), item.date(), item.amount()))
                        .toList(),
                locked.lines());
        List<NewLine> lines = new ArrayList<>();
        for (int i = 0; i < shares.size(); i++) {
            lines.addAll(PaymentRules.newLines(savedMeans.get(i).getId(), shares.get(i), null, rows));
        }
        allocations.insert(establishmentId, lines);
        receiptRepository.saveAndFlush(Receipt.builder()
                .establishmentId(establishmentId)
                .paymentId(payment.getId())
                .academicYearId(year.id())
                .yearLabel(year.label())
                .number(number)
                .content(content)
                .contentVersion(ReceiptContent.VERSION)
                .build());
        return payment;
    }

    /** The key is unique in the organization: another family may use it at the same moment. */
    private Payment insert(Payment payment) {
        try {
            return paymentRepository.saveAndFlush(payment);
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.isUniqueViolation(e, "uq_payment_idempotency_key")
                    ? ApiProblemException.conflict(ProblemCodes.PAYMENT_KEY_REUSED)
                    : e;
        }
    }

    /** AC-48: everything the paper needs, as it is now. */
    private ReceiptContent content(
            UUID establishmentId,
            PaymentRequest request,
            Locked locked,
            Map<UUID, AccountRow> rows,
            FamilyGuardian payer,
            List<Means> means,
            BigDecimal total,
            LocalDate today,
            AcademicYearRef year,
            UUID userId) {
        DocumentHeader header = establishmentApi.documentHeader(establishmentId).orElseThrow();
        StaffMember receiver = staffDirectory.describe(List.of(userId)).get(userId);
        List<Line> lines = locked.lines();
        List<ReceiptContent.Means> printed = new ArrayList<>();
        for (int i = 0; i < means.size(); i++) {
            Means item = means.get(i);
            printed.add(new ReceiptContent.Means(
                    i + 1,
                    item.method().name(),
                    FeePlanViews.money(item.amount()),
                    item.bank(),
                    item.number(),
                    item.date(),
                    item.holderName()));
        }
        return new ReceiptContent(
                new ReceiptContent.School(
                        header.establishmentId(),
                        header.nameFr(),
                        header.nameAr(),
                        header.addressFr(),
                        header.addressAr(),
                        header.phone()),
                new ReceiptContent.Organization(
                        header.organizationId(), header.legalNameFr(), header.legalNameAr(), header.taxId()),
                year.label(),
                new ReceiptContent.Payer(
                        payer.id(),
                        payer.names().lastNameFr(),
                        payer.names().firstNameFr(),
                        payer.names().lastNameAr(),
                        payer.names().firstNameAr()),
                request.getPaymentDate(),
                today,
                FeePlanViews.money(total),
                printed,
                ReceiptContent.children(lines, rows, locked.account().students()),
                FeePlanViews.money(total.subtract(SharingPlanner.total(lines))),
                new ReceiptContent.Person(userId, receiver == null ? null : receiver.displayName()));
    }

    /** AC-14. */
    private void checkDuplicate(
            UUID establishmentId, UUID familyId, List<Means> means, BigDecimal total, LocalDate paymentDate) {
        for (Means item : means) {
            if (item.method().hasStatus() && item.bank() != null && item.number() != null) {
                search.sameCheque(establishmentId, item.method(), item.bank(), item.number())
                        .ifPresent(id -> {
                            throw duplicate(com.myschool.api.model.PossibleDuplicateReason.SAME_CHEQUE, id);
                        });
            }
        }
        search.sameAmountAndDate(establishmentId, familyId, total, paymentDate).ifPresent(id -> {
            throw duplicate(com.myschool.api.model.PossibleDuplicateReason.SAME_AMOUNT_AND_DATE, id);
        });
    }

    private ApiProblemException duplicate(com.myschool.api.model.PossibleDuplicateReason reason, UUID paymentId) {
        return new ApiProblemException(
                HttpStatus.CONFLICT,
                ProblemCodes.PAYMENT_POSSIBLE_DUPLICATE,
                "Possible duplicate payment",
                List.of(),
                Map.of(
                        "duplicate",
                        views.duplicate(
                                reason, paymentRepository.findById(paymentId).orElseThrow())));
    }

    // ------------------------------------------------------------------------------------- read

    public com.myschool.api.model.Payment get(UUID establishmentId, UUID paymentId) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            return views.payment(paymentRepository
                    .findByIdAndEstablishmentId(paymentId, establishmentId)
                    .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.PAYMENT_NOT_FOUND)));
        });
    }

    /** Filters of the list; null = not used. */
    public record Criteria(
            @Nullable String q,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            com.myschool.api.model.@Nullable PaymentMethod method,
            @Nullable PaymentStatus status,
            @Nullable UUID person,
            @Nullable UUID family) {}

    /** AC-40: cancelled ones included. {@code sort}: checked by the contract. */
    public PaymentPage list(UUID establishmentId, Criteria criteria, int page, int size, String sort) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            var hits = search.list(
                    establishmentId,
                    new Filter(
                            texts.of(establishmentId, criteria.q()),
                            criteria.from(),
                            criteria.to(),
                            criteria.method() == null
                                    ? null
                                    : PaymentMeans.Method.valueOf(
                                            criteria.method().name()),
                            criteria.status() == null ? null : criteria.status().name(),
                            criteria.person(),
                            criteria.family()),
                    sort.startsWith("paymentDate"),
                    sort.endsWith(",asc"),
                    page,
                    size);
            return views.page(establishmentId, hits).page(FamilyAccountService.metadata(page, size, hits.total()));
        });
    }
}
