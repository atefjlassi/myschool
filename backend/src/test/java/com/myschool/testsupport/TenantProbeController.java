package com.myschool.testsupport;

import com.myschool.shared.tenant.TenantContext;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Test-only tenant-scoped endpoint (F-002 design section 9): {@code GET /api/v1/test/tenant-probe},
 * {@code OWNER} only. Returns the active tenant and the {@code tenant_id} of every membership row the
 * database lets this request see, with a native query that has NO tenant filter (RLS only).
 */
@TestComponent
@RestController
@RequiredArgsConstructor
public class TenantProbeController {

    public static final String PATH = "/api/v1/test/tenant-probe";

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    @GetMapping(PATH)
    @PreAuthorize("hasRole('OWNER')")
    @Transactional(readOnly = true)
    public Map<String, Object> probe() {
        List<UUID> rows = jdbcClient
                .sql("SELECT tenant_id FROM membership")
                .query(UUID.class)
                .list();
        return Map.of("tenantId", tenantContext.requireTenant(), "membershipTenantIds", rows);
    }

    /** Write probe (F-004 AC-8): a tenant {@code POST}, rejected while the organization is SUSPENDED. */
    @PostMapping(PATH)
    @PreAuthorize("hasRole('OWNER')")
    public Map<String, Object> write() {
        return Map.of("tenantId", tenantContext.requireTenant());
    }
}
