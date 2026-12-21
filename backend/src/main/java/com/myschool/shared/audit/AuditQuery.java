package com.myschool.shared.audit;

import com.myschool.shared.tenant.TenantMissingException;
import com.myschool.shared.tenant.TenantScope;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read side of the audit log, newest first ({@code occurred_at DESC, id DESC}), offset pagination.
 *
 * <ul>
 *   <li>{@link #page}: platform console (F-004 AC-21); RLS returns rows only under platform scope
 *       ({@code runAsPlatform}).
 *   <li>{@link #forTarget}: the per-record history of the current tenant (F-102 AC-33, ADR-0010
 *       amendment), through the {@code audit_tenant_read} policy. The only tenant-scope reader: it always
 *       requires a target and binds the current tenant explicitly (defense in depth). {@code
 *       AuditReadArchTest} forbids any other {@code SELECT … audit_event} in production code.
 * </ul>
 */
@Component
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AuditQuery {

    private static final String COLUMNS = "id, occurred_at, actor_type, actor_user_id, platform_scope, tenant_id,"
            + " action, target_type, target_id, context_type, context_id, outcome, reason, error_code, request_id";

    private final JdbcClient jdbcClient;

    public AuditPage page(AuditFilter filter, int page, int size) {
        if (page < 0 || size < 1) {
            throw new IllegalArgumentException("Invalid page request");
        }
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new LinkedHashMap<>();
        if (filter.organizationId() != null) {
            conditions.add("(tenant_id = :organizationId"
                    + " OR (target_type = 'ORGANIZATION' AND target_id = :organizationId))");
            params.put("organizationId", filter.organizationId());
        }
        if (filter.action() != null) {
            conditions.add("action = :action");
            params.put("action", filter.action());
        }
        if (filter.from() != null) {
            conditions.add("occurred_at >= :from");
            params.put("from", Timestamp.from(filter.from()));
        }
        if (filter.to() != null) {
            conditions.add("occurred_at < :to");
            params.put("to", Timestamp.from(filter.to()));
        }
        String where = conditions.isEmpty() ? "" : " WHERE " + String.join(" AND ", conditions);

        long total = jdbcClient
                .sql("SELECT count(*) FROM audit_event" + where)
                .params(params)
                .query(Long.class)
                .single();
        List<AuditRecord> content = jdbcClient
                .sql("SELECT " + COLUMNS + " FROM audit_event" + where
                        + " ORDER BY occurred_at DESC, id DESC LIMIT :limit OFFSET :offset")
                .params(params)
                .param("limit", size)
                .param("offset", (long) page * size)
                .query((rs, n) -> toRecord(rs))
                .list();
        return new AuditPage(content, page, size, total);
    }

    /**
     * Events of one record of the <strong>current tenant</strong>, with one of {@code outcomes}, never
     * platform-scope events.
     *
     * @throws com.myschool.shared.tenant.TenantMissingException when no tenant is bound
     */
    public AuditPage forTarget(AuditTarget target, Set<AuditOutcome> outcomes, int page, int size) {
        if (page < 0 || size < 1 || outcomes.isEmpty()) {
            throw new IllegalArgumentException("Invalid page request");
        }
        TenantScope scope = TenantContextHolder.get();
        if (scope == null || scope.tenantId() == null) {
            throw new TenantMissingException();
        }
        String targetCondition = target.includeContext()
                ? "((target_type = :type AND target_id = :id) OR (context_type = :type AND context_id = :id))"
                : "(target_type = :type AND target_id = :id)";
        String where =
                " WHERE tenant_id = :tenantId AND NOT platform_scope AND outcome IN (:outcomes) AND " + targetCondition;
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tenantId", scope.tenantId());
        params.put("outcomes", outcomes.stream().map(AuditOutcome::code).toList());
        params.put("type", target.type());
        params.put("id", target.id());

        long total = jdbcClient
                .sql("SELECT count(*) FROM audit_event" + where)
                .params(params)
                .query(Long.class)
                .single();
        List<AuditRecord> content = jdbcClient
                .sql("SELECT " + COLUMNS + " FROM audit_event" + where
                        + " ORDER BY occurred_at DESC, id DESC LIMIT :limit OFFSET :offset")
                .params(params)
                .param("limit", size)
                .param("offset", (long) page * size)
                .query((rs, n) -> toRecord(rs))
                .list();
        return new AuditPage(content, page, size, total);
    }

    private static AuditRecord toRecord(ResultSet rs) throws SQLException {
        return new AuditRecord(
                rs.getObject("id", UUID.class),
                rs.getTimestamp("occurred_at").toInstant(),
                AuditActorType.valueOf(rs.getString("actor_type")),
                rs.getObject("actor_user_id", UUID.class),
                rs.getBoolean("platform_scope"),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("action"),
                rs.getString("target_type"),
                rs.getObject("target_id", UUID.class),
                rs.getString("context_type"),
                rs.getObject("context_id", UUID.class),
                AuditOutcome.fromCode(rs.getString("outcome")),
                rs.getString("reason"),
                rs.getString("error_code"),
                rs.getString("request_id"));
    }
}
