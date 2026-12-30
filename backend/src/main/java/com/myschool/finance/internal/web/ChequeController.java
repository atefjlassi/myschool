package com.myschool.finance.internal.web;

import com.myschool.api.ChequesApi;
import com.myschool.api.model.ChequeBatchRequest;
import com.myschool.api.model.ChequeBatchResult;
import com.myschool.api.model.ChequeDepositRequest;
import com.myschool.api.model.ChequeGroup;
import com.myschool.api.model.ChequeMethod;
import com.myschool.api.model.ChequePage;
import com.myschool.finance.internal.service.ChequeBatchService;
import com.myschool.finance.internal.service.ChequeListService;
import java.time.LocalDate;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Cheques and traites by date, taken to the bank and cleared (F-106 AC-17 to AC-27, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class ChequeController implements ChequesApi {

    private final ChequeListService list;
    private final ChequeBatchService batch;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<ChequePage> listCheques(
            UUID establishmentId,
            ChequeGroup group,
            @Nullable ChequeMethod method,
            @Nullable String bank,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            @Nullable String q,
            Integer page,
            Integer size) {
        return ResponseEntity.ok(list.list(
                establishmentId, group, new ChequeListService.Criteria(method, bank, from, to, q), page, size));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'ACCOUNTANT')")
    public ResponseEntity<ChequeBatchResult> depositCheques(UUID establishmentId, ChequeDepositRequest request) {
        return ResponseEntity.ok(batch.deposit(establishmentId, request.getCheques(), request.getDate()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'ACCOUNTANT')")
    public ResponseEntity<ChequeBatchResult> undoChequeDeposits(UUID establishmentId, ChequeBatchRequest request) {
        return ResponseEntity.ok(batch.undoDeposit(establishmentId, request.getCheques()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'ACCOUNTANT')")
    public ResponseEntity<ChequeBatchResult> clearCheques(UUID establishmentId, ChequeDepositRequest request) {
        return ResponseEntity.ok(batch.clear(establishmentId, request.getCheques(), request.getDate()));
    }
}
