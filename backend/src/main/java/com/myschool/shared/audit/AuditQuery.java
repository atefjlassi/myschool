package com.myschool.shared.audit;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read side of the audit log for the platform console (AC-21): newest first ({@code occurred_at DESC,
 * id DESC}), offset pagination. RLS returns rows only under platform scope ({@code runAsPlatform});
 * anywhere else the page is empty.
 */
@Component
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AuditQuery {

    private static final String COLUMNS = "id, occurred_at, actor_type, actor_user_id, platform_scope, tenant_id,"
            + " action, target_type, target_id, outcome, reason, error_code, request_id";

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
                AuditOutcome.fromCode(rs.getString("outcome")),
                rs.getString("reason"),
                rs.getString("error_code"),
                rs.getString("request_id"));
    }
}
