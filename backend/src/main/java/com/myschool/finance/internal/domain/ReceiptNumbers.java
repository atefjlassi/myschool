package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantContext;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Receipt numbers without gap, per establishment and school year (F-105 AC-42, ADR-0005, ADR-0019 point 6). The row of
 * {@link ReceiptCounter} stays locked until the end of the caller's transaction (required), and a rollback gives the
 * number back: take it last, just before the rows are written.
 */
@Repository
@RequiredArgsConstructor
public class ReceiptNumbers {

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    @Transactional(propagation = Propagation.MANDATORY)
    public int next(UUID establishmentId, UUID academicYearId) {
        return jdbcClient
                .sql("INSERT INTO receipt_counter (tenant_id, establishment_id, academic_year_id, last_number,"
                        + " created_by, updated_by) VALUES (:tenantId, :establishmentId, :yearId, 1, :userId, :userId)"
                        + " ON CONFLICT ON CONSTRAINT uq_receipt_counter_year DO UPDATE"
                        + " SET last_number = receipt_counter.last_number + 1, updated_at = now(),"
                        + " updated_by = excluded.updated_by, version = receipt_counter.version + 1"
                        + " RETURNING last_number")
                .param("tenantId", tenantContext.requireTenant())
                .param("establishmentId", establishmentId)
                .param("yearId", academicYearId)
                .param("userId", tenantContext.currentUserId().orElse(null))
                .query(Integer.class)
                .single();
    }
}
