package com.myschool.finance.internal.web;

import com.myschool.api.FeePlansApi;
import com.myschool.api.model.DiscountRulesRequest;
import com.myschool.api.model.FeeCreateRequest;
import com.myschool.api.model.FeePlan;
import com.myschool.api.model.FeePlanCreateRequest;
import com.myschool.api.model.FeePlanCreated;
import com.myschool.api.model.FeePlanUpdateRequest;
import com.myschool.api.model.FeeReplaceRequest;
import com.myschool.finance.internal.service.FeePlanService;
import com.myschool.shared.web.PresentFieldsAdvice;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code …/academic-years/{academicYearId}/fee-plan/**} (F-104, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class FeePlanController implements FeePlansApi {

    private final FeePlanService service;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FeePlan> getFeePlan(UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(service.get(establishmentId, academicYearId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlanCreated> createFeePlan(
            UUID establishmentId, UUID academicYearId, FeePlanCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(establishmentId, academicYearId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlan> updateFeePlan(
            UUID establishmentId, UUID academicYearId, FeePlanUpdateRequest request) {
        return ResponseEntity.ok(
                service.update(establishmentId, academicYearId, request, PresentFieldsAdvice.present()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlan> addFee(UUID establishmentId, UUID academicYearId, FeeCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.addFee(establishmentId, academicYearId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlan> replaceFee(
            UUID establishmentId, UUID academicYearId, UUID feeId, FeeReplaceRequest request) {
        return ResponseEntity.ok(service.replaceFee(establishmentId, academicYearId, feeId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Void> deleteFee(UUID establishmentId, UUID academicYearId, UUID feeId, Long version) {
        service.deleteFee(establishmentId, academicYearId, feeId, version);
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlan> replaceDiscountRules(
            UUID establishmentId, UUID academicYearId, DiscountRulesRequest request) {
        return ResponseEntity.ok(service.replaceRules(establishmentId, academicYearId, request));
    }
}
