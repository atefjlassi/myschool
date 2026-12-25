package com.myschool.finance.internal.web;

import com.myschool.api.FamilyAccountsApi;
import com.myschool.api.model.CancelReasonRequest;
import com.myschool.api.model.CreditUseRequest;
import com.myschool.api.model.FamilyAccount;
import com.myschool.api.model.FamilyAccountPage;
import com.myschool.api.model.PaymentEffect;
import com.myschool.api.model.PaymentEffectRequest;
import com.myschool.api.model.Refund;
import com.myschool.api.model.RefundRequest;
import com.myschool.api.model.SharingProposal;
import com.myschool.api.model.SharingProposalRequest;
import com.myschool.finance.internal.service.FamilyAccountService;
import com.myschool.finance.internal.service.MoneyService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** What a family owes to one establishment, its credit and refunds, and effects (F-105, ADR-0014 1b (h)). */
@RestController
@RequiredArgsConstructor
class FamilyAccountController implements FamilyAccountsApi {

    private final FamilyAccountService service;
    private final MoneyService money;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyAccountPage> listFamilyAccounts(
            UUID establishmentId, String q, Integer page, Integer size) {
        return ResponseEntity.ok(service.search(establishmentId, q, page, size));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyAccount> getFamilyAccount(UUID establishmentId, UUID familyId) {
        return ResponseEntity.ok(service.get(establishmentId, familyId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<SharingProposal> proposeSharing(
            UUID establishmentId, UUID familyId, SharingProposalRequest request) {
        return ResponseEntity.ok(service.propose(establishmentId, familyId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyAccount> useCredit(UUID establishmentId, UUID familyId, CreditUseRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(money.useCredit(establishmentId, familyId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Void> undoCreditUse(UUID establishmentId, UUID creditUseId) {
        money.undoCreditUse(establishmentId, creditUseId);
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Refund> recordRefund(UUID establishmentId, UUID familyId, RefundRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(money.refund(establishmentId, familyId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Refund> cancelRefund(UUID establishmentId, UUID refundId, CancelReasonRequest request) {
        return ResponseEntity.ok(money.cancelRefund(establishmentId, refundId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<PaymentEffect> previewPaymentEffect(UUID establishmentId, PaymentEffectRequest request) {
        return ResponseEntity.ok(money.effect(establishmentId, request));
    }
}
