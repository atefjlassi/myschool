package com.myschool.identity.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import java.util.List;

/**
 * F-006 design 8 / 9 (counter drift): recomputes the binding from {@code membership} as the owner under
 * {@code app.platform} and compares it with what the trigger maintained.
 */
final class AccountBindingVerification {

    private static final String RECOMPUTED_TENANTS = """
            SELECT user_id::text || ':' || tenant_id::text || ':'
                   || count(*) FILTER (WHERE membership_role_is_staff(role)) || ':'
                   || count(*) FILTER (WHERE NOT membership_role_is_staff(role))
              FROM membership WHERE status = 'ACTIVE'
             GROUP BY user_id, tenant_id ORDER BY 1
            """;

    private static final String STORED_TENANTS = """
            SELECT user_id::text || ':' || tenant_id::text || ':' || staff_count || ':' || family_count
              FROM account_binding_tenant ORDER BY 1
            """;

    private static final String RECOMPUTED_HEADERS = """
            SELECT user_id::text || ':' || count(DISTINCT tenant_id) || ':'
                   || coalesce(min(tenant_id::text) FILTER (WHERE membership_role_is_staff(role)), '-')
              FROM membership WHERE status = 'ACTIVE'
             GROUP BY user_id ORDER BY 1
            """;

    /** Headers of users with no active membership keep {@code tenant_count = 0} and are left out. */
    private static final String STORED_HEADERS = """
            SELECT user_id::text || ':' || tenant_count || ':' || coalesce(staff_tenant_id::text, '-')
              FROM account_binding WHERE tenant_count > 0 ORDER BY 1
            """;

    private AccountBindingVerification() {}

    static void assertConsistent(TenantFixture fixture) {
        fixture.asOwner(() -> {
            assertThat(list(fixture, STORED_TENANTS)).isEqualTo(list(fixture, RECOMPUTED_TENANTS));
            assertThat(list(fixture, STORED_HEADERS)).isEqualTo(list(fixture, RECOMPUTED_HEADERS));
            return null;
        });
    }

    private static List<String> list(TenantFixture fixture, String sql) {
        return fixture.owner().sql(sql).query(String.class).list();
    }
}
