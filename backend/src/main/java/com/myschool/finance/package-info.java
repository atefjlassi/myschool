/**
 * Finance: fee plans, invoices, payments (cash/cheque/transfer), receipts.
 *
 * <p>Other modules may only use types in this root package or its published events.
 */
@ApplicationModule(
        displayName = "Finance",
        allowedDependencies = {"platform", "shared"})
package com.myschool.finance;

import org.springframework.modulith.ApplicationModule;
