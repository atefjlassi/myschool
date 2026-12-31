package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantContext;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The payments received in MySchool ({@code origin = 'RECEIVED'}, F-110) by establishment and filter, and those that
 * look like a new one (F-105 AC-14, AC-40). Plain SQL: every statement filters {@code tenant_id} itself, besides RLS.
 * User input is always a parameter, never logged.
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class PaymentSearch {

    /** The most urgent one, in this order (contract {@code PaymentStatus}). */
    private static final String STATUS = "CASE WHEN p.cancelled_at IS NOT NULL THEN 'CANCELLED'"
            + " WHEN bool_or(m.status = 'REJECTED') THEN 'MEANS_REJECTED'"
            + " WHEN bool_or(m.status = 'RETURNED') THEN 'MEANS_RETURNED'"
            + " WHEN bool_or(m.status = 'RECEIVED') THEN 'TO_CASH' ELSE 'CASHED' END";

    /**
     * Who or what the text of the search means here.
     *
     * @param familyIds families that paid
     * @param studentIds students something was paid for
     * @param number receipt number, or null
     * @param yearLabel school year typed with the number, or null
     */
    public record Text(
            Collection<UUID> familyIds,
            Collection<UUID> studentIds,
            @Nullable Integer number,
            @Nullable String yearLabel) {}

    public record Filter(
            @Nullable Text text,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            PaymentMeans.@Nullable Method method,
            @Nullable String status,
            @Nullable UUID recordedBy,
            @Nullable UUID familyId) {}

    /** A payment and its status. */
    public record Hit(UUID paymentId, String status) {}

    /** One page, in the order asked. */
    public record Hits(List<Hit> content, long total) {}

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    public Hits list(
            UUID establishmentId, Filter filter, boolean byPaymentDate, boolean ascending, int page, int size) {
        Map<String, Object> params = params(establishmentId);
        String from = " FROM payment p JOIN payment_means m ON m.tenant_id = p.tenant_id AND m.payment_id = p.id"
                + " WHERE p.tenant_id = :tenantId AND p.establishment_id = :establishmentId AND p.origin = 'RECEIVED'"
                + conditions(filter, params) + " GROUP BY p.id";
        if (filter.status() != null) {
            from += " HAVING " + STATUS + " = :status";
            params.put("status", filter.status());
        }
        long total = jdbcClient
                .sql("SELECT count(*) FROM (SELECT p.id" + from + ") found")
                .params(params)
                .query(Long.class)
                .single();
        String direction = ascending ? " ASC" : " DESC";
        List<Hit> content = total == 0
                ? List.of()
                : jdbcClient
                        .sql("SELECT p.id, " + STATUS + " AS status" + from + " ORDER BY "
                                + (byPaymentDate ? "p.payment_date" : "p.recorded_at") + direction + ", p.id"
                                + direction
                                + " LIMIT :limit OFFSET :offset")
                        .params(params)
                        .param("limit", size)
                        .param("offset", (long) page * size)
                        .query((rs, n) -> new Hit(rs.getObject("id", UUID.class), rs.getString("status")))
                        .list();
        return new Hits(content, total);
    }

    /** On {@code payment p}: paid by one of the families, for one of the students, or with this receipt number. */
    static String condition(Text text, Map<String, Object> params) {
        StringBuilder where = new StringBuilder("(p.family_id = ANY (:families) OR EXISTS (SELECT 1 FROM"
                + " payment_allocation a JOIN payment_means n ON n.tenant_id = a.tenant_id AND n.id = a.payment_means_id"
                + " WHERE a.tenant_id = p.tenant_id AND a.establishment_id = p.establishment_id"
                + " AND n.payment_id = p.id AND a.student_id = ANY (:students))");
        params.put("families", text.familyIds().toArray(UUID[]::new));
        params.put("students", text.studentIds().toArray(UUID[]::new));
        if (text.number() != null) {
            where.append(" OR EXISTS (SELECT 1 FROM receipt c WHERE c.tenant_id = p.tenant_id"
                    + " AND c.payment_id = p.id AND c.number = :number");
            params.put("number", text.number());
            if (text.yearLabel() != null) {
                where.append(" AND c.year_label = :yearLabel");
                params.put("yearLabel", text.yearLabel());
            }
            where.append(')');
        }
        return where.append(')').toString();
    }

    private static String conditions(Filter filter, Map<String, Object> params) {
        StringBuilder where = new StringBuilder();
        Text text = filter.text();
        if (text != null) {
            where.append(" AND ").append(condition(text, params));
        }
        if (filter.from() != null) {
            where.append(" AND p.payment_date >= :from");
            params.put("from", filter.from());
        }
        if (filter.to() != null) {
            where.append(" AND p.payment_date <= :to");
            params.put("to", filter.to());
        }
        if (filter.method() != null) {
            where.append(" AND EXISTS (SELECT 1 FROM payment_means n WHERE n.tenant_id = p.tenant_id"
                    + " AND n.payment_id = p.id AND n.method = :method)");
            params.put("method", filter.method().name());
        }
        if (filter.recordedBy() != null) {
            where.append(" AND p.recorded_by = :recordedBy");
            params.put("recordedBy", filter.recordedBy());
        }
        if (filter.familyId() != null) {
            where.append(" AND p.family_id = :familyId");
            params.put("familyId", filter.familyId());
        }
        return where.toString();
    }

    /** Number of means of each kind, by payment. */
    public Map<UUID, Map<PaymentMeans.Method, Integer>> methods(Collection<UUID> paymentIds) {
        Map<UUID, Map<PaymentMeans.Method, Integer>> counts = new HashMap<>();
        if (!paymentIds.isEmpty()) {
            jdbcClient
                    .sql("SELECT payment_id, method, count(*) AS n, min(line_no) AS first FROM payment_means"
                            + " WHERE tenant_id = :tenantId AND payment_id = ANY (:ids) GROUP BY payment_id, method"
                            + " ORDER BY payment_id, first")
                    .param("tenantId", tenantContext.requireTenant())
                    .param("ids", paymentIds.toArray(UUID[]::new))
                    .query(rs -> {
                        counts.computeIfAbsent(rs.getObject("payment_id", UUID.class), id -> new LinkedHashMap<>())
                                .put(PaymentMeans.Method.valueOf(rs.getString("method")), rs.getInt("n"));
                    });
        }
        return counts;
    }

    /** Everyone who recorded a payment here. */
    public Set<UUID> people(UUID establishmentId) {
        return new HashSet<>(jdbcClient
                .sql("SELECT DISTINCT recorded_by FROM payment WHERE tenant_id = :tenantId"
                        + " AND origin = 'RECEIVED' AND establishment_id = :establishmentId")
                .params(params(establishmentId))
                .query(UUID.class)
                .list());
    }

    /** The family that made this payment: it never changes. */
    public Optional<UUID> familyOfPayment(UUID establishmentId, UUID paymentId) {
        return one("SELECT family_id FROM payment WHERE origin = 'RECEIVED' AND", establishmentId, paymentId);
    }

    /** Empty for money paid before MySchool. */
    public Optional<UUID> paymentOfMeans(UUID establishmentId, UUID meansId) {
        return one(
                "SELECT payment_id FROM payment_means WHERE EXISTS (SELECT 1 FROM payment p WHERE p.tenant_id ="
                        + " payment_means.tenant_id AND p.id = payment_means.payment_id AND p.origin = 'RECEIVED') AND",
                establishmentId,
                meansId);
    }

    /** The family that paid, by means; one that is not here is missing. */
    public Map<UUID, UUID> familiesOfMeans(UUID establishmentId, Collection<UUID> meansIds) {
        Map<UUID, UUID> families = new HashMap<>();
        jdbcClient
                .sql("SELECT m.id, p.family_id FROM payment_means m JOIN payment p ON p.tenant_id = m.tenant_id"
                        + " AND p.id = m.payment_id AND p.origin = 'RECEIVED' WHERE m.tenant_id = :tenantId"
                        + " AND m.establishment_id = :establishmentId AND m.id = ANY (:ids)")
                .params(params(establishmentId))
                .param("ids", meansIds.toArray(UUID[]::new))
                .query(rs -> {
                    families.put(rs.getObject("id", UUID.class), rs.getObject("family_id", UUID.class));
                });
        return families;
    }

    private Optional<UUID> one(String select, UUID establishmentId, UUID id) {
        return jdbcClient
                .sql(select + " tenant_id = :tenantId AND establishment_id = :establishmentId AND id = :id")
                .params(params(establishmentId))
                .param("id", id)
                .query(UUID.class)
                .optional();
    }

    /** The family has a payment here, cancelled ones included, of any origin. */
    public boolean hasPayment(UUID establishmentId, UUID familyId) {
        return Boolean.TRUE.equals(jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM payment WHERE tenant_id = :tenantId"
                        + " AND establishment_id = :establishmentId AND family_id = :familyId)")
                .params(params(establishmentId))
                .param("familyId", familyId)
                .query(Boolean.class)
                .single());
    }

    /** AC-14: the payment that holds a live cheque (or traite) with this bank and number, the most recent one. */
    public Optional<UUID> sameCheque(UUID establishmentId, PaymentMeans.Method method, String bank, String number) {
        return jdbcClient
                .sql(
                        "SELECT p.id FROM payment_means m JOIN payment p ON p.tenant_id = m.tenant_id AND p.id = m.payment_id"
                                + " WHERE m.tenant_id = :tenantId AND m.establishment_id = :establishmentId"
                                + " AND m.method IN ('CHEQUE', 'BILL_OF_EXCHANGE') AND m.method = :method"
                                + " AND lower(m.bank) = lower(:bank) AND lower(m.number) = lower(:number)"
                                + " AND m.status IN ('RECEIVED', 'CLEARED') AND p.cancelled_at IS NULL"
                                + " AND p.origin = 'RECEIVED'"
                                + " ORDER BY p.recorded_at DESC LIMIT 1")
                .params(params(establishmentId))
                .param("method", method.name())
                .param("bank", bank)
                .param("number", number)
                .query(UUID.class)
                .optional();
    }

    /** AC-14: a payment not cancelled of the same family with the same amount and date. */
    public Optional<UUID> sameAmountAndDate(UUID establishmentId, UUID familyId, BigDecimal total, LocalDate date) {
        return jdbcClient
                .sql("SELECT id FROM payment WHERE tenant_id = :tenantId AND establishment_id = :establishmentId"
                        + " AND family_id = :familyId AND total = :total AND payment_date = :date"
                        + " AND cancelled_at IS NULL AND origin = 'RECEIVED' ORDER BY recorded_at DESC LIMIT 1")
                .params(params(establishmentId))
                .param("familyId", familyId)
                .param("total", total)
                .param("date", date)
                .query(UUID.class)
                .optional();
    }

    private Map<String, Object> params(UUID establishmentId) {
        Map<String, Object> params = new HashMap<>();
        params.put("tenantId", tenantContext.requireTenant());
        params.put("establishmentId", establishmentId);
        return params;
    }
}
