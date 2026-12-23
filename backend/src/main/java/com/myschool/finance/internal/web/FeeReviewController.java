package com.myschool.finance.internal.web;

import com.myschool.api.FeeReviewsApi;
import com.myschool.api.model.FeeReview;
import com.myschool.api.model.FeeReviewDecisionRequest;
import com.myschool.api.model.FeeReviewPage;
import com.myschool.finance.internal.service.FeeReviewService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Discounts and past amounts waiting for a decision (F-104 AC-30, rule 4). */
@RestController
@RequiredArgsConstructor
class FeeReviewController implements FeeReviewsApi {

    private final FeeReviewService service;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<FeeReviewPage> listFeeReviews(Integer page, Integer size, UUID establishment) {
        return ResponseEntity.ok(service.list(establishment, page, size));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<FeeReview> decideFeeReview(
            UUID establishmentId, UUID feeReviewId, FeeReviewDecisionRequest request) {
        return ResponseEntity.ok(service.decide(establishmentId, feeReviewId, request));
    }
}
