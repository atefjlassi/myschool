package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantContext;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The cheques and traites of an establishment that still need something (F-106 AC-17 to AC-20). Those of a cancelled
 * payment stay {@code RECEIVED} in the table: every statement leaves them out. Plain SQL: every statement filters
 * {@code tenant_id} itself, besides RLS. User input is always a parameter, never logged.
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class ChequeSearch {

    /** AC-17. */
    public enum Group {
        TO_DEPOSIT("m.means_date, p.recorded_at, m.id"),
        UPCOMING("m.means_date, p.recorded_at, m.id"),
        DEPOSITED("m.deposited_on, m.means_date, m.id"),
        REJECTED("m.status_date DESC, m.status_changed_at DESC, m.id");

        private final String order;

        Group(String order) {
            this.order = order;
        }
    }

    /**
     * Whose cheque, or which one.
     *
     * @param familyIds families that paid
     * @param studentIds students something was paid for
     * @param number a part of the number of the cheque
     */
    public record Text(Collection<UUID> familyIds, Collection<UUID> studentIds, String number) {

        @Override
        public String toString() {
            return "Text[redacted]";
        }
    }

    public record Filter(
            PaymentMeans.@Nullable Method method,
            @Nullable String bank,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            @Nullable Text text) {

        public static final Filter NONE = new Filter(null, null, null, null, null);
    }

    public record Count(int count, BigDecimal total) {}

    private static final String GROUP = "CASE WHEN m.status = 'REJECTED' THEN 'REJECTED'"
            + " WHEN m.deposited_on IS NOT NULL THEN 'DEPOSITED'"
            + " WHEN m.means_date <= :today THEN 'TO_DEPOSIT' ELSE 'UPCOMING' END";

    /** Of any origin: money paid before MySchool never holds a cheque. */
    private static final String FROM = " FROM payment_means m JOIN payment p ON p.tenant_id = m.tenant_id"
            + " AND p.id = m.payment_id WHERE m.tenant_id = :tenantId AND m.establishment_id = :establishmentId"
            + " AND m.method IN ('CHEQUE', 'BILL_OF_EXCHANGE') AND m.status IN ('RECEIVED', 'REJECTED')"
            + " AND p.cancelled_at IS NULL";

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    /** Every group, empty ones included. */
    public Map<Group, Count> counts(UUID establishmentId, Filter filter, LocalDate today) {
        Map<Group, Count> counts = new EnumMap<>(Group.class);
        for (Group group : Group.values()) {
            counts.put(group, new Count(0, BigDecimal.ZERO.setScale(3)));
        }
        Map<String, Object> params = params(establishmentId);
        params.put("today", today);
        String sql = "SELECT " + GROUP + " AS cheque_group, count(*) AS n, sum(m.amount) AS total" + FROM
                + conditions(filter, params) + " GROUP BY 1";
        jdbcClient.sql(sql).params(params).query(rs -> {
            counts.put(
                    Group.valueOf(rs.getString("cheque_group")), new Count(rs.getInt("n"), rs.getBigDecimal("total")));
        });
        return counts;
    }

    /** Ids of the means of one page, in the order of the group. */
    public List<UUID> page(UUID establishmentId, Group group, Filter filter, LocalDate today, int page, int size) {
        Map<String, Object> params = params(establishmentId);
        params.put("today", today);
        params.put("group", group.name());
        return jdbcClient
                .sql("SELECT m.id" + FROM + conditions(filter, params) + " AND " + GROUP + " = :group ORDER BY "
                        + group.order + " LIMIT :limit OFFSET :offset")
                .params(params)
                .param("limit", size)
                .param("offset", (long) page * size)
                .query(UUID.class)
                .list();
    }

    /** Banks of the four groups, by name. */
    public List<String> banks(UUID establishmentId) {
        return jdbcClient
                .sql("SELECT DISTINCT m.bank" + FROM + " AND m.bank IS NOT NULL ORDER BY m.bank")
                .params(params(establishmentId))
                .query(String.class)
                .list();
    }

    /** One was recorded once, whatever became of it (AC-35). */
    public boolean any(UUID establishmentId) {
        return Boolean.TRUE.equals(jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM payment_means m WHERE m.tenant_id = :tenantId"
                        + " AND m.establishment_id = :establishmentId AND m.method IN ('CHEQUE', 'BILL_OF_EXCHANGE'))")
                .params(params(establishmentId))
                .query(Boolean.class)
                .single());
    }

    private static String conditions(Filter filter, Map<String, Object> params) {
        StringBuilder where = new StringBuilder();
        if (filter.method() != null) {
            where.append(" AND m.method = :method");
            params.put("method", filter.method().name());
        }
        if (filter.bank() != null) {
            where.append(" AND m.bank = :bank");
            params.put("bank", filter.bank());
        }
        if (filter.from() != null) {
            where.append(" AND m.means_date >= :from");
            params.put("from", filter.from());
        }
        if (filter.to() != null) {
            where.append(" AND m.means_date <= :to");
            params.put("to", filter.to());
        }
        if (filter.text() != null) {
            where.append(" AND (p.family_id = ANY (:families) OR position(lower(:number) IN lower(m.number)) > 0"
                    + " OR EXISTS (SELECT 1 FROM payment_allocation a WHERE a.tenant_id = m.tenant_id"
                    + " AND a.payment_means_id = m.id AND a.student_id = ANY (:students)))");
            params.put("families", filter.text().familyIds().toArray(UUID[]::new));
            params.put("students", filter.text().studentIds().toArray(UUID[]::new));
            params.put("number", filter.text().number());
        }
        return where.toString();
    }

    private Map<String, Object> params(UUID establishmentId) {
        Map<String, Object> params = new HashMap<>();
        params.put("tenantId", tenantContext.requireTenant());
        params.put("establishmentId", establishmentId);
        return params;
    }
}
