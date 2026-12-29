package com.myschool.finance.internal.web;

import com.myschool.api.LateFamiliesApi;
import com.myschool.api.model.LateDays;
import com.myschool.api.model.LateFamilyPage;
import com.myschool.api.model.MoneyOverview;
import com.myschool.api.model.MoneyTotals;
import com.myschool.finance.internal.service.LateFamilyService;
import com.myschool.finance.internal.service.LateFamilyService.Filters;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Families with a late amount, numbers for everybody, totals for the OWNER (F-106, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class LateFamilyController implements LateFamiliesApi {

    private final LateFamilyService service;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<LateFamilyPage> listLateFamilies(
            UUID establishmentId,
            @Nullable String q,
            @Nullable UUID offeredLevelId,
            @Nullable UUID schoolClassId,
            @Nullable LateDays lateDays,
            Boolean rejectedCheque,
            Boolean former,
            String sort,
            Integer page,
            Integer size) {
        return ResponseEntity.ok(service.list(
                establishmentId,
                new Filters(q, offeredLevelId, schoolClassId, lateDays, rejectedCheque, former),
                sort,
                page,
                size));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<MoneyOverview> getMoneyOverview(UUID establishmentId) {
        return ResponseEntity.ok(service.overview(establishmentId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER')")
    public ResponseEntity<MoneyTotals> getMoneyTotals(
            UUID establishmentId,
            @Nullable String q,
            @Nullable UUID offeredLevelId,
            @Nullable UUID schoolClassId,
            @Nullable LateDays lateDays,
            Boolean rejectedCheque,
            Boolean former) {
        return ResponseEntity.ok(service.totals(
                establishmentId, new Filters(q, offeredLevelId, schoolClassId, lateDays, rejectedCheque, former)));
    }
}
