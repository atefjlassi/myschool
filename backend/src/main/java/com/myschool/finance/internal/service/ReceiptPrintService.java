package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.RECEIPT_OPENED;
import static com.myschool.finance.FinanceAuditActions.TARGET_PAYMENT;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;

import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.PaymentSearch;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.finance.internal.domain.ReceiptRepository;
import com.myschool.finance.internal.service.ReceiptPaper.State;
import com.myschool.finance.internal.service.ReceiptPaper.Stopped;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.pdf.PdfRenderer;
import com.myschool.shared.pdf.PdfRenderer.Pdf;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.time.Clock;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Prints a receipt (F-105 AC-44 to AC-52). Not a pure read: the first PDF is the original, in the transaction that
 * makes it. If the PDF fails, nothing is written.
 */
@Service
@RequiredArgsConstructor
public class ReceiptPrintService {

    private static final String TEMPLATE = "receipt";

    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final PaymentSearch search;
    private final ReceiptRepository receiptRepository;
    private final ReceiptNames.Finder names;
    private final PdfRenderer renderer;
    private final FeePlanService plans;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;
    private final Clock clock;

    /**
     * @param fileName the number of the receipt, no personal name
     * @param original false = duplicate
     */
    public record Printed(byte[] content, String fileName, boolean original) {}

    public Printed print(UUID establishmentId, UUID paymentId, boolean arabic) {
        Optional<UUID> familyId = transactions.readOnly(() -> search.familyOfPayment(establishmentId, paymentId));
        AuditEntry target = AuditEntry.builder(RECEIPT_OPENED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_PAYMENT, paymentId)
                .build();
        AuditEntry entry =
                familyId.map(id -> target.withContext(TARGET_FAMILY, id)).orElse(target);
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    // one print at a time for a receipt: the names added are written once. Locked before the payment
                    // is read: a click undone at the same moment prints "Annulé" (F-106 AC-52)
                    Receipt receipt = receiptRepository
                            .lockByPaymentId(paymentId)
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.PAYMENT_NOT_FOUND));
                    Payment payment = paymentRepository
                            .findByIdAndEstablishmentId(paymentId, establishmentId)
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.PAYMENT_NOT_FOUND));
                    Printed printed = print(payment, receipt, arabic);
                    auditLog.record(entry);
                    return printed;
                }));
    }

    private Printed print(Payment payment, Receipt receipt, boolean arabic) {
        ReceiptContent content = ReceiptContent.fromJson(receipt.getContent());
        Map<String, String> known = ReceiptNames.parse(receipt.getAddedNames());
        Map<String, String> added = names.complete(content, payment.getFamilyId(), arabic, known);
        ReceiptNames inLanguage = new ReceiptNames(content, arabic, added);
        if (inLanguage.schoolNameMissing()) {
            throw ApiProblemException.conflict(ProblemCodes.RECEIPT_ARABIC_NAME_MISSING);
        }
        if (!added.equals(known)) {
            receipt.setAddedNames(ReceiptNames.json(added));
            receiptRepository.saveAndFlush(receipt);
        }
        boolean original = receiptRepository.open(
                        receipt.getId(),
                        clock.instant(),
                        tenantContext.currentUserId().orElseThrow())
                == 1;
        Map<Integer, Stopped> stopped = meansRepository.findByPaymentIdOrderByLineNoAsc(payment.getId()).stream()
                .filter(item -> item.getStatus() == Status.REJECTED || item.getStatus() == Status.RETURNED)
                .collect(Collectors.toMap(
                        item -> item.getLineNo().intValue(),
                        item -> new Stopped(item.getStatus(), item.getStatusDate())));
        State state = new State(receipt.getNumber(), !original, payment.getCancelledAt() != null, stopped);
        String number = String.format(Locale.ROOT, "%05d", receipt.getNumber());
        return new Printed(
                pdf(
                        ReceiptPaper.of(content, inLanguage, state, arabic),
                        (arabic ? "وصل خلاص " : "Reçu ") + receipt.getYearLabel() + " / " + number),
                "recu-" + receipt.getYearLabel() + "-" + number + ".pdf",
                original);
    }

    /** Two copies on one page; when one does not fit, each copy gets its own page (AC-46). */
    private byte[] pdf(ReceiptPaper paper, String title) {
        Pdf pdf = renderer.render(TEMPLATE, Map.of("r", paper), title);
        if (pdf.overflow() && paper.half()) {
            pdf = renderer.render(TEMPLATE, Map.of("r", paper.onFullPages()), title);
        }
        return pdf.content();
    }
}
