package com.myschool.finance.internal.web;

import com.myschool.api.SubscriptionsApi;
import com.myschool.api.model.Subscription;
import com.myschool.api.model.SubscriptionCreateRequest;
import com.myschool.api.model.SubscriptionEndRequest;
import com.myschool.api.model.SubscriptionList;
import com.myschool.finance.internal.service.SubscriptionService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Subscriptions to the services of a school (F-104 AC-18..AC-22, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class SubscriptionController implements SubscriptionsApi {

    private final SubscriptionService service;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<SubscriptionList> listSubscriptions(
            UUID establishmentId, UUID academicYearId, UUID schoolServiceId) {
        return ResponseEntity.ok(service.list(establishmentId, academicYearId, schoolServiceId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<SubscriptionList> addSubscriptions(
            UUID establishmentId, UUID academicYearId, UUID schoolServiceId, SubscriptionCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.add(establishmentId, academicYearId, schoolServiceId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Subscription> endSubscription(
            UUID establishmentId, UUID subscriptionId, SubscriptionEndRequest request) {
        return ResponseEntity.ok(service.end(establishmentId, subscriptionId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Void> cancelSubscription(UUID establishmentId, UUID subscriptionId, Long version) {
        service.cancel(establishmentId, subscriptionId, version);
        return ResponseEntity.noContent().build();
    }
}
