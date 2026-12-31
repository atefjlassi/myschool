package com.myschool.finance.internal.web;

import com.myschool.api.OpeningBalancesApi;
import com.myschool.api.model.OpeningBalanceChangePage;
import com.myschool.api.model.OpeningBalanceEffect;
import com.myschool.api.model.OpeningBalanceEffectRequest;
import com.myschool.api.model.OpeningBalanceList;
import com.myschool.api.model.OpeningBalanceSaveRequest;
import com.myschool.api.model.OpeningBalanceSaved;
import com.myschool.finance.internal.service.OpeningBalanceService;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * Opening balances (F-110, ADR-0014 scope). Not for those who receive money: "paid ahead" makes a month paid without a
 * receipt (business rule 6).
 */
@RestController
@RequiredArgsConstructor
class OpeningBalanceController implements OpeningBalancesApi {

    private final OpeningBalanceService service;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<OpeningBalanceList> listOpeningBalances(
            UUID establishmentId, @Nullable UUID schoolClassId, Boolean withoutClass) {
        return ResponseEntity.ok(service.list(establishmentId, schoolClassId, withoutClass));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<OpeningBalanceSaved> saveOpeningBalances(
            UUID establishmentId, OpeningBalanceSaveRequest request) {
        return ResponseEntity.ok(service.save(establishmentId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<List<OpeningBalanceEffect>> previewOpeningBalances(
            UUID establishmentId, OpeningBalanceEffectRequest request) {
        return ResponseEntity.ok(service.effects(establishmentId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<OpeningBalanceChangePage> listOpeningBalanceChanges(
            UUID establishmentId, @Nullable UUID schoolClassId, Boolean withoutClass, Integer page, Integer size) {
        return ResponseEntity.ok(service.changes(establishmentId, schoolClassId, withoutClass, page, size));
    }
}
