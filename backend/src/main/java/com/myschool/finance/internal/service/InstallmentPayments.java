package com.myschool.finance.internal.service;

import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Which installments are paid, even partly. F-105 answers it; until then, none. */
@Component
class InstallmentPayments {

    Set<UUID> paid(Collection<UUID> installmentIds) {
        return Set.of();
    }
}
