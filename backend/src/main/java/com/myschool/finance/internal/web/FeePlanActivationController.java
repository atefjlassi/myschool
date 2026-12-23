package com.myschool.finance.internal.web;

import com.myschool.api.FeePlanActivationApi;
import com.myschool.api.model.FeePlan;
import com.myschool.api.model.FeePlanActivateRequest;
import com.myschool.api.model.FeePlanActivationPreview;
import com.myschool.api.model.FeePlanChangeEffect;
import com.myschool.api.model.FeePlanChangePreviewRequest;
import com.myschool.api.model.FeePlanMonthRequest;
import com.myschool.finance.internal.service.FeePlanActivationService;
import com.myschool.finance.internal.service.FeePlanService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Activation of a fee plan and changes of an active one (F-104, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class FeePlanActivationController implements FeePlanActivationApi {

    private final FeePlanActivationService activation;
    private final FeePlanService plans;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlanActivationPreview> previewFeePlanActivation(
            UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(activation.preview(establishmentId, academicYearId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlan> activateFeePlan(
            UUID establishmentId, UUID academicYearId, FeePlanActivateRequest request) {
        return ResponseEntity.ok(activation.activate(establishmentId, academicYearId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlanChangeEffect> previewFeePlanChange(
            UUID establishmentId, UUID academicYearId, FeePlanChangePreviewRequest request) {
        return ResponseEntity.ok(plans.previewChange(establishmentId, academicYearId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeePlan> stopFee(
            UUID establishmentId, UUID academicYearId, UUID feeId, FeePlanMonthRequest request) {
        return ResponseEntity.ok(plans.stopFee(establishmentId, academicYearId, feeId, request));
    }
}
