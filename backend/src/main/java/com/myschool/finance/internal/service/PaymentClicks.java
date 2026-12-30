package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.shared.tenant.TenantContext;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Who can undo a click of the payment table, and until when (F-106 AC-52, ADR-0027 point 3). */
@Component
@RequiredArgsConstructor
class PaymentClicks {

    private static final Duration UNDO = Duration.ofMinutes(10);

    private final AllocationStore allocations;
    private final TenantContext tenantContext;
    private final Clock clock;

    static Instant undoUntil(Payment payment) {
        return payment.getRecordedAt().plus(UNDO);
    }

    /**
     * Their own click, less than 10 minutes ago by the clock of the server, not cancelled, a receipt that was never
     * opened (the parent may already hold it), and no credit of this payment used on another month since (AC-53).
     */
    boolean undoableByCaller(Payment payment, Receipt receipt) {
        return payment.isOneClick()
                && payment.getCancelledAt() == null
                && receipt.getFirstOpenedAt() == null
                && tenantContext
                        .currentUserId()
                        .filter(payment.getRecordedBy()::equals)
                        .isPresent()
                && clock.instant().isBefore(undoUntil(payment))
                && !allocations.paysByCredit(payment.getId());
    }
}
