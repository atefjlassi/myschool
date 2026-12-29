package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeans.RejectionReason;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.domain.PaymentMeansStatusChange;
import com.myschool.finance.internal.domain.PaymentMeansStatusChangeRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Writes the status of a cheque or a traite with its history (F-105 AC-18). The caller planned, checked and locked. */
@Component
@RequiredArgsConstructor
class ChequeStatus {

    private final PaymentMeansStatusChangeRepository statusChanges;
    private final FeePlanViews planViews;
    private final Clock clock;

    /**
     * Now as the database keeps it, and never the instant of the change before: the lines of two changes are never
     * mixed.
     */
    Instant nextChange(PaymentMeans means) {
        Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
        Instant before = means.getStatusChangedAt();
        return before == null || now.isAfter(before) ? now : before.plus(1, ChronoUnit.MICROS);
    }

    /** @param date null = put back, today */
    void change(
            PaymentMeans means,
            Status to,
            @Nullable LocalDate date,
            @Nullable RejectionReason rejectionReason,
            @Nullable String returnReason,
            Instant at) {
        statusChanges.save(PaymentMeansStatusChange.builder()
                .paymentMeansId(means.getId())
                .fromStatus(means.getStatus())
                .toStatus(to)
                .effectiveDate(date == null ? planViews.today() : date)
                .changedAt(at)
                .rejectionReason(rejectionReason)
                .returnReason(returnReason)
                .build());
        means.setStatus(to);
        means.setStatusDate(date);
        means.setStatusChangedAt(at);
        means.setRejectionReason(rejectionReason);
        means.setReturnReason(returnReason);
    }
}
