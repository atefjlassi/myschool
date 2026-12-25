package com.myschool.finance.internal.web;

import com.myschool.api.PaymentsApi;
import com.myschool.api.model.CancelReasonRequest;
import com.myschool.api.model.CashDesk;
import com.myschool.api.model.Locale;
import com.myschool.api.model.Payment;
import com.myschool.api.model.PaymentMeansClearRequest;
import com.myschool.api.model.PaymentMeansRejectRequest;
import com.myschool.api.model.PaymentMeansReturnRequest;
import com.myschool.api.model.PaymentMethod;
import com.myschool.api.model.PaymentPage;
import com.myschool.api.model.PaymentRequest;
import com.myschool.api.model.PaymentReversalPage;
import com.myschool.api.model.PaymentStatus;
import com.myschool.api.model.ReceiptPrintRequest;
import com.myschool.api.model.VersionRequest;
import com.myschool.finance.internal.service.MoneyService;
import com.myschool.finance.internal.service.PaymentJournalService;
import com.myschool.finance.internal.service.PaymentService;
import com.myschool.finance.internal.service.ReceiptPrintService;
import java.time.LocalDate;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code /establishments/{establishmentId}/payments/**}, cash desk, receipts (F-105, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class PaymentController implements PaymentsApi {

    private final PaymentService service;
    private final MoneyService money;
    private final PaymentJournalService journal;
    private final ReceiptPrintService receipts;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<PaymentPage> listPayments(
            UUID establishmentId,
            @Nullable String q,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            @Nullable PaymentMethod method,
            @Nullable PaymentStatus status,
            @Nullable UUID person,
            @Nullable UUID family,
            Integer page,
            Integer size,
            String sort) {
        return ResponseEntity.ok(service.list(
                establishmentId,
                new PaymentService.Criteria(q, from, to, method, status, person, family),
                page,
                size,
                sort));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<Payment> recordPayment(UUID establishmentId, PaymentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.record(establishmentId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<Payment> getPayment(UUID establishmentId, UUID paymentId) {
        return ResponseEntity.ok(service.get(establishmentId, paymentId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Payment> cancelPayment(UUID establishmentId, UUID paymentId, CancelReasonRequest request) {
        return ResponseEntity.ok(money.cancel(establishmentId, paymentId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'ACCOUNTANT')")
    public ResponseEntity<Payment> clearPaymentMeans(
            UUID establishmentId, UUID paymentId, UUID paymentMeansId, PaymentMeansClearRequest request) {
        return ResponseEntity.ok(money.clear(establishmentId, paymentId, paymentMeansId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'ACCOUNTANT')")
    public ResponseEntity<Payment> rejectPaymentMeans(
            UUID establishmentId, UUID paymentId, UUID paymentMeansId, PaymentMeansRejectRequest request) {
        return ResponseEntity.ok(money.reject(establishmentId, paymentId, paymentMeansId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Payment> returnPaymentMeans(
            UUID establishmentId, UUID paymentId, UUID paymentMeansId, PaymentMeansReturnRequest request) {
        return ResponseEntity.ok(money.giveBack(establishmentId, paymentId, paymentMeansId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Payment> putBackPaymentMeans(
            UUID establishmentId, UUID paymentId, UUID paymentMeansId, VersionRequest request) {
        return ResponseEntity.ok(money.putBack(establishmentId, paymentId, paymentMeansId, request.getVersion()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<PaymentReversalPage> listPaymentReversals(
            UUID establishmentId,
            @Nullable String q,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            @Nullable UUID person,
            @Nullable UUID family,
            Integer page,
            Integer size) {
        return ResponseEntity.ok(journal.reversals(
                establishmentId, new PaymentJournalService.Criteria(q, from, to, person, family), page, size));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<CashDesk> getCashDesk(UUID establishmentId, @Nullable LocalDate day) {
        return ResponseEntity.ok(journal.cashDesk(establishmentId, day));
    }

    /** Never cached: it holds names, and the next one is a duplicate. */
    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<Resource> printReceipt(UUID establishmentId, UUID paymentId, ReceiptPrintRequest request) {
        ReceiptPrintService.Printed printed =
                receipts.print(establishmentId, paymentId, request.getLanguage() == Locale.AR);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .cacheControl(CacheControl.noStore())
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.inline()
                                .filename(printed.fileName())
                                .build()
                                .toString())
                .header("X-Receipt-Copy", printed.original() ? "ORIGINAL" : "DUPLICATE")
                .body(new ByteArrayResource(printed.content()));
    }
}
