package com.myschool.finance.internal.domain;

import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.domain.PaymentSearch.Text;
import com.myschool.shared.tenant.TenantContext;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What was done on which day in an establishment: cancellations, refunds, cash desk (F-105 AC-40, AC-53..AC-56). Always
 * by day of recording in Tunisia, never by payment date. Plain SQL: every statement filters {@code tenant_id} itself,
 * besides RLS.
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class PaymentJournal {

    /**
     * The oldest payment a refund {@code r} took from. One of {@code origin = 'OPENING'} (F-110) only when there is no
     * other: it cannot be opened.
     */
    private static final String REFUNDED_PAYMENT = "(SELECT p.id FROM refund_line l JOIN payment_means m"
            + " ON m.tenant_id = l.tenant_id AND m.id = l.payment_means_id JOIN payment p ON p.tenant_id = m.tenant_id"
            + " AND p.id = m.payment_id WHERE l.tenant_id = r.tenant_id AND l.refund_id = r.id"
            + " ORDER BY p.origin = 'OPENING', p.recorded_at, p.id LIMIT 1)";

    /** @param refundId null = the payment was cancelled */
    public record Reversal(UUID paymentId, @Nullable UUID refundId) {}

    public record Reversals(List<Reversal> content, long total) {}

    /** Days and person of the cancellation, or of the recording of the refund. */
    public record Filter(
            @Nullable Text text,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            @Nullable UUID person,
            @Nullable UUID familyId) {}

    /** What one person received by one method on a day. */
    public record Received(UUID userId, Method method, BigDecimal amount) {}

    public enum MovementType {
        PAYMENT_CANCELLED,
        REFUND,
        REFUND_CANCELLED
    }

    /**
     * Money that goes out, or comes back, on a day.
     *
     * @param amount never negative
     * @param cash the part of it in cash
     * @param method of a refund
     * @param paymentRecordedAt of a cancelled payment
     * @param fromOpening a refund of money paid before MySchool only (F-110): its payment cannot be opened
     */
    public record Movement(
            MovementType type,
            Instant at,
            UUID userId,
            UUID paymentId,
            UUID familyId,
            BigDecimal amount,
            BigDecimal cash,
            @Nullable Method method,
            @Nullable Instant paymentRecordedAt,
            boolean fromOpening) {}

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    // ------------------------------------------------------------------------------------- cancellations and refunds

    /** Most recent first. */
    public Reversals reversals(UUID establishmentId, Filter filter, int page, int size) {
        Map<String, Object> params = params(establishmentId);
        String payments = "SELECT p.id AS payment_id, NULL::uuid AS refund_id, p.cancelled_at AS at FROM payment p"
                + " WHERE p.tenant_id = :tenantId AND p.establishment_id = :establishmentId AND p.cancelled_at IS NOT NULL"
                + " AND p.origin = 'RECEIVED'"
                + conditions(filter, "p.cancelled_on", "p.cancelled_by", "p.family_id", params);
        String refunds = "SELECT " + REFUNDED_PAYMENT + ", r.id, r.recorded_at FROM refund r"
                + " WHERE r.tenant_id = :tenantId AND r.establishment_id = :establishmentId"
                + conditions(filter, "r.recorded_on", "r.created_by", "r.family_id", params);
        if (filter.text() != null) {
            String text = PaymentSearch.condition(filter.text(), params);
            payments += " AND " + text;
            refunds += " AND EXISTS (SELECT 1 FROM refund_line l JOIN payment_means m ON m.tenant_id = l.tenant_id"
                    + " AND m.id = l.payment_means_id JOIN payment p ON p.tenant_id = m.tenant_id AND p.id = m.payment_id"
                    + " WHERE l.tenant_id = r.tenant_id AND l.refund_id = r.id AND " + text + ")";
        }
        String all = "(" + payments + " UNION ALL " + refunds + ") reversal";
        long total = jdbcClient
                .sql("SELECT count(*) FROM " + all)
                .params(params)
                .query(Long.class)
                .single();
        List<Reversal> content = total == 0
                ? List.of()
                : jdbcClient
                        .sql("SELECT payment_id, refund_id FROM " + all
                                + " ORDER BY at DESC, payment_id DESC, refund_id DESC LIMIT :limit OFFSET :offset")
                        .params(params)
                        .param("limit", size)
                        .param("offset", (long) page * size)
                        .query((rs, n) -> new Reversal(
                                rs.getObject("payment_id", UUID.class), rs.getObject("refund_id", UUID.class)))
                        .list();
        return new Reversals(content, total);
    }

    private static String conditions(
            Filter filter, String day, String person, String family, Map<String, Object> params) {
        StringBuilder where = new StringBuilder();
        if (filter.from() != null) {
            where.append(" AND ").append(day).append(" >= :from");
            params.put("from", filter.from());
        }
        if (filter.to() != null) {
            where.append(" AND ").append(day).append(" <= :to");
            params.put("to", filter.to());
        }
        if (filter.person() != null) {
            where.append(" AND ").append(person).append(" = :person");
            params.put("person", filter.person());
        }
        if (filter.familyId() != null) {
            where.append(" AND ").append(family).append(" = :familyId");
            params.put("familyId", filter.familyId());
        }
        return where.toString();
    }

    /** Everyone who cancelled a payment or refunded here. */
    public Set<UUID> reversalPeople(UUID establishmentId) {
        return new HashSet<>(jdbcClient
                .sql("SELECT cancelled_by FROM payment WHERE tenant_id = :tenantId"
                        + " AND establishment_id = :establishmentId AND cancelled_at IS NOT NULL AND origin = 'RECEIVED'"
                        + " UNION SELECT created_by FROM refund WHERE tenant_id = :tenantId"
                        + " AND establishment_id = :establishmentId AND created_by IS NOT NULL")
                .params(params(establishmentId))
                .query(UUID.class)
                .list());
    }

    // ------------------------------------------------------------------------------------- cash desk

    /**
     * Payments recorded on this day, most recent first; those cancelled later too, so that a past day never changes.
     *
     * @param recordedBy null = everyone
     */
    public List<UUID> recorded(UUID establishmentId, LocalDate day, @Nullable UUID recordedBy) {
        return jdbcClient
                // origin: see recordedOn
                .sql("SELECT p.id FROM payment p" + recordedOn(recordedBy) + " ORDER BY p.recorded_at DESC, p.id DESC")
                .params(day(establishmentId, day, recordedBy))
                .query(UUID.class)
                .list();
    }

    public List<Received> received(UUID establishmentId, LocalDate day, @Nullable UUID recordedBy) {
        return jdbcClient
                // origin: see recordedOn
                .sql("SELECT p.recorded_by, m.method, sum(m.amount) AS amount FROM payment p JOIN payment_means m"
                        + " ON m.tenant_id = p.tenant_id AND m.payment_id = p.id" + recordedOn(recordedBy)
                        + " GROUP BY p.recorded_by, m.method")
                .params(day(establishmentId, day, recordedBy))
                .query((rs, n) -> new Received(
                        rs.getObject("recorded_by", UUID.class),
                        Method.valueOf(rs.getString("method")),
                        rs.getBigDecimal("amount")))
                .list();
    }

    /** Of {@code payment p}: received in MySchool. */
    private static String recordedOn(@Nullable UUID recordedBy) {
        return " WHERE p.tenant_id = :tenantId AND p.establishment_id = :establishmentId AND p.recorded_on = :day"
                + " AND p.origin = 'RECEIVED'"
                + (recordedBy == null ? "" : " AND p.recorded_by = :recordedBy");
    }

    /**
     * Made on this day, most recent first (AC-54).
     *
     * @param recordedBy only the cancellations of the payments of this person, and no refund (AC-56); null = everything
     */
    public List<Movement> movements(UUID establishmentId, LocalDate day, @Nullable UUID recordedBy) {
        String sql = "SELECT 'PAYMENT_CANCELLED' AS type, p.cancelled_at AS at, p.cancelled_by AS user_id,"
                + " p.id AS payment_id, p.family_id, p.total AS amount, COALESCE((SELECT sum(m.amount)"
                + " FROM payment_means m WHERE m.tenant_id = p.tenant_id AND m.payment_id = p.id"
                + " AND m.method = 'CASH'), 0) AS cash, NULL AS method, p.recorded_at AS payment_recorded_at,"
                + " false AS from_opening"
                + " FROM payment p WHERE p.tenant_id = :tenantId AND p.establishment_id = :establishmentId"
                + " AND p.origin = 'RECEIVED' AND p.cancelled_on = :day"
                + (recordedBy == null ? "" : " AND p.recorded_by = :recordedBy");
        if (recordedBy == null) {
            sql += " UNION ALL SELECT 'REFUND', r.recorded_at, r.created_by" + refund("r.recorded_on")
                    + " UNION ALL SELECT 'REFUND_CANCELLED', r.cancelled_at, r.cancelled_by" + refund("r.cancelled_on");
        }
        return jdbcClient
                .sql(sql + " ORDER BY at DESC, payment_id")
                .params(day(establishmentId, day, recordedBy))
                .query((rs, n) -> {
                    String method = rs.getString("method");
                    OffsetDateTime recordedAt = rs.getObject("payment_recorded_at", OffsetDateTime.class);
                    return new Movement(
                            MovementType.valueOf(rs.getString("type")),
                            rs.getObject("at", OffsetDateTime.class).toInstant(),
                            rs.getObject("user_id", UUID.class),
                            rs.getObject("payment_id", UUID.class),
                            rs.getObject("family_id", UUID.class),
                            rs.getBigDecimal("amount"),
                            rs.getBigDecimal("cash"),
                            method == null ? null : Method.valueOf(method),
                            recordedAt == null ? null : recordedAt.toInstant(),
                            rs.getBoolean("from_opening"));
                })
                .list();
    }

    private static String refund(String day) {
        return ", " + REFUNDED_PAYMENT
                + ", r.family_id, r.amount, CASE WHEN r.method = 'CASH' THEN r.amount ELSE 0 END,"
                + " r.method, NULL::timestamptz, NOT EXISTS (SELECT 1 FROM refund_line l JOIN payment_means m"
                + " ON m.tenant_id = l.tenant_id AND m.id = l.payment_means_id JOIN payment p"
                + " ON p.tenant_id = m.tenant_id AND p.id = m.payment_id WHERE l.tenant_id = r.tenant_id"
                + " AND l.refund_id = r.id AND p.origin = 'RECEIVED') FROM refund r WHERE r.tenant_id = :tenantId"
                + " AND r.establishment_id = :establishmentId AND " + day + " = :day";
    }

    private Map<String, Object> day(UUID establishmentId, LocalDate day, @Nullable UUID recordedBy) {
        Map<String, Object> params = params(establishmentId);
        params.put("day", day);
        if (recordedBy != null) {
            params.put("recordedBy", recordedBy);
        }
        return params;
    }

    private Map<String, Object> params(UUID establishmentId) {
        Map<String, Object> params = new HashMap<>();
        params.put("tenantId", tenantContext.requireTenant());
        params.put("establishmentId", establishmentId);
        return params;
    }
}
