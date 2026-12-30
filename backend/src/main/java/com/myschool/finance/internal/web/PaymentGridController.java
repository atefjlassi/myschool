package com.myschool.finance.internal.web;

import com.myschool.api.PaymentGridApi;
import com.myschool.api.model.CancelReasonRequest;
import com.myschool.api.model.Payment;
import com.myschool.api.model.PaymentGrid;
import com.myschool.api.model.PaymentGridClick;
import com.myschool.api.model.PaymentGridClickRequest;
import com.myschool.api.model.PaymentGridMonth;
import com.myschool.api.model.PaymentGridTotals;
import com.myschool.finance.internal.service.MoneyService;
import com.myschool.finance.internal.service.PaymentGridService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Payment table by class, with one-click payment (F-106 AC-45 to AC-61, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class PaymentGridController implements PaymentGridApi {

    private final PaymentGridService service;
    private final MoneyService money;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<PaymentGrid> getPaymentGrid(
            UUID establishmentId, UUID academicYearId, @Nullable UUID offeredLevelId, @Nullable UUID schoolClassId) {
        return ResponseEntity.ok(service.grid(establishmentId, academicYearId, offeredLevelId, schoolClassId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<PaymentGridMonth> getPaymentGridMonth(
            UUID establishmentId, UUID academicYearId, UUID studentId, String month) {
        return ResponseEntity.ok(service.month(establishmentId, academicYearId, studentId, month));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<PaymentGridClick> payGridMonth(
            UUID establishmentId, UUID academicYearId, UUID studentId, String month, PaymentGridClickRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.pay(establishmentId, academicYearId, studentId, month, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER')")
    public ResponseEntity<PaymentGridTotals> getPaymentGridTotals(
            UUID establishmentId, UUID academicYearId, @Nullable UUID offeredLevelId, @Nullable UUID schoolClassId) {
        return ResponseEntity.ok(service.totals(establishmentId, academicYearId, offeredLevelId, schoolClassId));
    }

    /** Whose click it is, is decided in the service. */
    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<Payment> undoGridPayment(UUID establishmentId, UUID paymentId, CancelReasonRequest request) {
        return ResponseEntity.ok(money.undoClick(establishmentId, paymentId, request));
    }
}
