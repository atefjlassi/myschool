package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantContext;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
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
 * What a whole establishment is owed (F-106), added up by the database at each read and never stored (ADR-0027). Same
 * rule as {@code AccountRow.label}: something is left, and the due date is before today. Plain SQL: every statement
 * filters {@code tenant_id} itself, besides RLS.
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class DueStore {

    /**
     * What one student owes here, in every school year.
     *
     * @param lateSince the oldest late due date; null = nothing late
     * @param lateOfEarlierYears part of {@code late}, opening balances included (F-110 AC-9)
     */
    public record StudentDue(
            UUID studentId,
            BigDecimal late,
            @Nullable LocalDate lateSince,
            BigDecimal lateOfEarlierYears,
            BigDecimal toCome) {}

    /** Always {@code charged = paid + covered + late + toCome}. */
    public record YearSums(
            BigDecimal charged, BigDecimal paid, BigDecimal covered, BigDecimal late, BigDecimal toCome) {}

    /** The active installments here, of any origin, with what they received. */
    private static final String ROWS = "WITH received AS (SELECT a.installment_id,"
            + " sum(a.amount) AS total, sum(a.amount) FILTER (WHERE m.status = 'RECEIVED') AS covered"
            + " FROM payment_allocation a JOIN payment_means m ON m.tenant_id = a.tenant_id"
            + " AND m.id = a.payment_means_id WHERE a.tenant_id = :tenantId AND a.establishment_id = :establishmentId"
            + " AND a.released_at IS NULL GROUP BY a.installment_id),"
            + " due AS (SELECT i.student_id, i.academic_year_id, i.origin, i.due_date, i.amount,"
            + " COALESCE(r.covered, 0) AS covered, i.amount - COALESCE(r.total, 0) AS rest"
            + " FROM installment i LEFT JOIN received r ON r.installment_id = i.id"
            + " WHERE i.tenant_id = :tenantId AND i.establishment_id = :establishmentId AND i.status = 'ACTIVE')";

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    /** Every student with something left here. */
    public List<StudentDue> owing(UUID establishmentId, LocalDate today, Collection<UUID> earlierYearIds) {
        return jdbcClient
                .sql(ROWS + " SELECT student_id,"
                        + " COALESCE(sum(rest) FILTER (WHERE due_date < :today), 0) AS late,"
                        + " min(due_date) FILTER (WHERE due_date < :today) AS late_since,"
                        + " COALESCE(sum(rest) FILTER (WHERE due_date < :today"
                        + " AND (origin = 'OPENING' OR academic_year_id = ANY (:earlier))), 0) AS late_earlier,"
                        + " COALESCE(sum(rest) FILTER (WHERE due_date >= :today), 0) AS to_come"
                        + " FROM due WHERE rest > 0 GROUP BY student_id")
                .params(params(establishmentId))
                .param("today", today)
                .param("earlier", earlierYearIds.toArray(UUID[]::new))
                .query((rs, n) -> new StudentDue(
                        rs.getObject("student_id", UUID.class),
                        rs.getBigDecimal("late").setScale(3),
                        rs.getObject("late_since", LocalDate.class),
                        rs.getBigDecimal("late_earlier").setScale(3),
                        rs.getBigDecimal("to_come").setScale(3)))
                .list();
    }

    /** One school year, for everybody: what the plan charged, without opening balances (F-110 AC-9). */
    public YearSums year(UUID establishmentId, UUID academicYearId, LocalDate today) {
        return jdbcClient
                .sql(ROWS
                        + " SELECT COALESCE(sum(amount), 0) AS charged, COALESCE(sum(amount - rest - covered), 0) AS paid,"
                        + " COALESCE(sum(covered), 0) AS covered,"
                        + " COALESCE(sum(rest) FILTER (WHERE due_date < :today), 0) AS late,"
                        + " COALESCE(sum(rest) FILTER (WHERE due_date >= :today), 0) AS to_come"
                        + " FROM due WHERE academic_year_id = :yearId AND origin = 'PLAN'")
                .params(params(establishmentId))
                .param("today", today)
                .param("yearId", academicYearId)
                .query((rs, n) -> new YearSums(
                        rs.getBigDecimal("charged").setScale(3),
                        rs.getBigDecimal("paid").setScale(3),
                        rs.getBigDecimal("covered").setScale(3),
                        rs.getBigDecimal("late").setScale(3),
                        rs.getBigDecimal("to_come").setScale(3)))
                .single();
    }

    /** The next day something is due, today included. */
    public Optional<LocalDate> nextDueDate(UUID establishmentId, LocalDate today) {
        return Optional.ofNullable(jdbcClient
                .sql(ROWS + " SELECT min(due_date) AS next FROM due WHERE rest > 0 AND due_date >= :today")
                .params(params(establishmentId))
                .param("today", today)
                .query((rs, n) -> new LocalDate[] {rs.getObject("next", LocalDate.class)})
                .single()[0]);
    }

    /** Something was charged here (AC-35), of any origin. */
    public boolean anyCharge(UUID establishmentId) {
        return Boolean.TRUE.equals(jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM installment WHERE tenant_id = :tenantId"
                        + " AND establishment_id = :establishmentId AND status = 'ACTIVE')")
                .params(params(establishmentId))
                .query(Boolean.class)
                .single());
    }

    /** Something was charged for this school year (AC-35). */
    public boolean anyCharge(UUID establishmentId, UUID academicYearId) {
        return Boolean.TRUE.equals(jdbcClient
                .sql("SELECT EXISTS (SELECT 1 FROM installment WHERE tenant_id = :tenantId"
                        + " AND establishment_id = :establishmentId AND academic_year_id = :yearId"
                        + " AND origin = 'PLAN' AND status = 'ACTIVE')")
                .params(params(establishmentId))
                .param("yearId", academicYearId)
                .query(Boolean.class)
                .single());
    }

    /**
     * AC-7: students with an installment that is late now and that a cheque paid until it was rejected. A cheque put back
     * since, or of a cancelled payment, does not count. Of any origin: a cheque can pay an opening balance.
     */
    public Set<UUID> lateByRejection(UUID establishmentId, LocalDate today) {
        return new HashSet<>(jdbcClient
                .sql("SELECT DISTINCT i.student_id FROM payment_means m"
                        + " JOIN payment p ON p.tenant_id = m.tenant_id AND p.id = m.payment_id"
                        + " JOIN payment_allocation a ON a.tenant_id = m.tenant_id AND a.payment_means_id = m.id"
                        + " AND a.release_reason = 'MEANS_REJECTED' AND a.released_at = m.status_changed_at"
                        + " JOIN installment i ON i.tenant_id = a.tenant_id AND i.id = a.installment_id"
                        + " WHERE m.tenant_id = :tenantId AND m.establishment_id = :establishmentId"
                        + " AND m.status = 'REJECTED' AND p.cancelled_at IS NULL AND i.status = 'ACTIVE'"
                        + " AND i.due_date < :today AND i.amount > COALESCE((SELECT sum(l.amount)"
                        + " FROM payment_allocation l WHERE l.tenant_id = i.tenant_id AND l.installment_id = i.id"
                        + " AND l.released_at IS NULL), 0)")
                .params(params(establishmentId))
                .param("today", today)
                .query(UUID.class)
                .list());
    }

    /** Everyone charged here in a school year, whatever became of their enrollment. */
    public Set<UUID> chargedInYear(UUID establishmentId, UUID academicYearId) {
        return new HashSet<>(jdbcClient
                .sql("SELECT DISTINCT student_id FROM installment WHERE tenant_id = :tenantId"
                        + " AND establishment_id = :establishmentId AND academic_year_id = :yearId"
                        + " AND origin = 'PLAN' AND status = 'ACTIVE'")
                .params(params(establishmentId))
                .param("yearId", academicYearId)
                .query(UUID.class)
                .list());
    }

    private Map<String, Object> params(UUID establishmentId) {
        Map<String, Object> params = new HashMap<>();
        params.put("tenantId", tenantContext.requireTenant());
        params.put("establishmentId", establishmentId);
        return params;
    }
}
