package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.AllocationStore;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Which installments are paid, for the rules of F-104: any live amount is on it, even a part, a cheque not cleared or
 * used credit (F-105 AC-28).
 */
@Component
@RequiredArgsConstructor
class InstallmentPayments {

    private final AllocationStore allocations;

    Set<UUID> paid(Collection<UUID> installmentIds) {
        return allocations.withLiveAmount(installmentIds);
    }
}
