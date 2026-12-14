package com.myschool.testsupport;

import com.myschool.shared.tenant.TenantScope;
import com.myschool.shared.tenant.internal.TenantContextHolder;

/** Test-only binding of the tenant scope (production binding is restricted by ArchUnit). */
public final class TenantTestSupport {

    private TenantTestSupport() {}

    public static void bind(TenantScope scope) {
        TenantContextHolder.bind(scope);
    }

    public static void clear() {
        TenantContextHolder.clear();
    }
}
