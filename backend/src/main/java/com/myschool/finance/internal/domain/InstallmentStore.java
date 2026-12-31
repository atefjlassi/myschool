package com.myschool.finance.internal.domain;

import com.myschool.finance.internal.domain.Installment.CancelReason;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reads and writes installments in batches. What calculates prices reads and writes the rows of the plan only
 * ({@code origin = 'PLAN'}); an opening balance has its own methods (F-110, ADR-0030). Plain SQL: Hibernate's tenant
 * filter does not apply, so every statement filters {@code tenant_id} itself, besides RLS. Runs in the caller's
 * transaction (required).
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class InstallmentStore {

    private static final int BATCH = 1_000;

    /** Of the plan: the default origin. */
    private static final String INSERT = """
            INSERT INTO installment (tenant_id, student_id, establishment_id, academic_year_id, fee_id,
                                     offered_level_id, period_key, start_date, end_date, due_date, list_amount,
                                     discount_type, discount_rate, discount_amount, amount, created_by, updated_by)
            VALUES (:tenantId, :studentId, :establishmentId, :academicYearId, :feeId, :offeredLevelId, :periodKey,
                    :startDate, :endDate, :dueDate, :listAmount, :discountType, :discountRate, :discountAmount,
                    :amount, :userId, :userId)
            ON CONFLICT ON CONSTRAINT uq_installment_period DO UPDATE
               SET offered_level_id = excluded.offered_level_id, start_date = excluded.start_date,
                   end_date = excluded.end_date, due_date = excluded.due_date, list_amount = excluded.list_amount,
                   discount_type = excluded.discount_type, discount_rate = excluded.discount_rate,
                   discount_amount = excluded.discount_amount, amount = excluded.amount, corrected = false,
                   status = 'ACTIVE', cancel_reason = NULL, updated_at = now(), updated_by = excluded.updated_by,
                   version = installment.version + 1
             WHERE installment.status = 'CANCELLED'
            """;

    /** One per student and establishment ({@code uq_installment_opening}). */
    private static final String SAVE_OPENING = """
            INSERT INTO installment (tenant_id, student_id, establishment_id, academic_year_id, origin, period_key,
                                     start_date, end_date, due_date, list_amount, amount, created_by, updated_by)
            VALUES (:tenantId, :studentId, :establishmentId, :academicYearId, 'OPENING', :periodKey,
                    :dueDate, :dueDate, :dueDate, :amount, :amount, :userId, :userId)
            ON CONFLICT (tenant_id, student_id, establishment_id) WHERE origin = 'OPENING' DO UPDATE
               SET list_amount = excluded.list_amount, amount = excluded.amount,
                   start_date = CASE installment.status WHEN 'ACTIVE' THEN installment.start_date ELSE excluded.start_date END,
                   end_date = CASE installment.status WHEN 'ACTIVE' THEN installment.end_date ELSE excluded.end_date END,
                   due_date = CASE installment.status WHEN 'ACTIVE' THEN installment.due_date ELSE excluded.due_date END,
                   status = 'ACTIVE', cancel_reason = NULL, updated_at = now(), updated_by = excluded.updated_by,
                   version = installment.version + 1
            """;

    private static final String UPDATE = """
            UPDATE installment
               SET offered_level_id = :offeredLevelId, list_amount = :listAmount, discount_type = :discountType,
                   discount_rate = :discountRate, discount_amount = :discountAmount, amount = :amount,
                   corrected = :corrected, status = CASE WHEN :cancelReason::varchar IS NULL THEN 'ACTIVE' ELSE 'CANCELLED' END,
                   cancel_reason = :cancelReason, updated_at = now(), updated_by = :userId, version = version + 1
             WHERE id = :id AND tenant_id = :tenantId AND version = :version AND origin = 'PLAN'
            """;

    /** Of any origin: an opening balance has its own name, and no fee. */
    private static final String OWED = "SELECT i.id, i.student_id, i.academic_year_id, i.fee_id, i.period_key,"
            + " i.start_date, i.due_date, i.amount, f.kind, COALESCE(f.sort_order, 0) AS sort_order,"
            + " CASE i.origin WHEN 'OPENING' THEN :openingFr ELSE COALESCE(s.name_fr, f.name_fr) END AS name_fr,"
            + " CASE WHEN i.origin = 'OPENING' THEN :openingAr WHEN s.id IS NULL THEN f.name_ar ELSE s.name_ar END"
            + " AS name_ar FROM installment i LEFT JOIN fee f ON f.tenant_id = i.tenant_id AND f.id = i.fee_id"
            + " LEFT JOIN school_service s ON s.tenant_id = f.tenant_id AND s.id = f.school_service_id"
            + " WHERE i.tenant_id = :tenantId AND i.establishment_id = :establishmentId AND i.status = 'ACTIVE'";

    private final NamedParameterJdbcOperations jdbc;
    private final TenantContext tenantContext;

    /** Cancelled ones included, by due date. */
    public List<Installment> ofStudents(Collection<UUID> studentIds, UUID academicYearId) {
        if (studentIds.isEmpty()) {
            return List.of();
        }
        return jdbc.query(
                "SELECT * FROM installment WHERE tenant_id = :tenantId AND academic_year_id = :yearId"
                        + " AND origin = 'PLAN' AND student_id = ANY (:ids) ORDER BY due_date, start_date, id",
                tenant().addValue("yearId", academicYearId).addValue("ids", studentIds.toArray(UUID[]::new)),
                InstallmentStore::map);
    }

    public Optional<Installment> find(UUID installmentId, UUID establishmentId) {
        return jdbc
                .query(
                        "SELECT * FROM installment WHERE tenant_id = :tenantId AND establishment_id = :establishmentId"
                                + " AND id = :id AND origin = 'PLAN'",
                        tenant().addValue("establishmentId", establishmentId).addValue("id", installmentId),
                        InstallmentStore::map)
                .stream()
                .findFirst();
    }

    /**
     * F-105: what these students were charged by the establishment, in every school year, not cancelled. A former
     * student keeps their rows here (ADR-0017 point 5).
     */
    public List<OwedInstallment> owed(UUID establishmentId, Collection<UUID> studentIds) {
        return studentIds.isEmpty()
                ? List.of()
                : jdbc.query(
                        OWED + " AND i.student_id = ANY (:ids)",
                        owedParams()
                                .addValue("establishmentId", establishmentId)
                                .addValue("ids", studentIds.toArray(UUID[]::new)),
                        InstallmentStore::mapOwed);
    }

    /** Those of these installments that are here and not cancelled, whatever the family (F-105 AC-35). */
    public List<OwedInstallment> owedById(UUID establishmentId, Collection<UUID> installmentIds) {
        return installmentIds.isEmpty()
                ? List.of()
                : jdbc.query(
                        OWED + " AND i.id = ANY (:ids)",
                        owedParams()
                                .addValue("establishmentId", establishmentId)
                                .addValue("ids", installmentIds.toArray(UUID[]::new)),
                        InstallmentStore::mapOwed);
    }

    /**
     * Those of these students with an installment not cancelled in the establishment, of any origin (ADR-0014 1b (h)).
     */
    public Set<UUID> charged(UUID establishmentId, Collection<UUID> studentIds) {
        return studentIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        "SELECT DISTINCT student_id FROM installment WHERE tenant_id = :tenantId"
                                + " AND establishment_id = :establishmentId AND student_id = ANY (:ids)"
                                + " AND status = 'ACTIVE'",
                        tenant().addValue("establishmentId", establishmentId)
                                .addValue("ids", studentIds.toArray(UUID[]::new)),
                        UUID.class));
    }

    /** Those of these installments that belong to another establishment of the organization, of any origin. */
    public Set<UUID> elsewhere(UUID establishmentId, Collection<UUID> installmentIds) {
        return new HashSet<>(jdbc.queryForList(
                "SELECT id FROM installment WHERE tenant_id = :tenantId AND establishment_id <> :establishmentId"
                        + " AND id = ANY (:ids)",
                tenant().addValue("establishmentId", establishmentId)
                        .addValue("ids", installmentIds.toArray(UUID[]::new)),
                UUID.class));
    }

    /** Of any origin, by id, after the students and the plans (F-105 design, "Locks and concurrency"). */
    public void lock(Collection<UUID> installmentIds) {
        jdbc.query(
                "SELECT id FROM installment WHERE tenant_id = :tenantId AND id = ANY (:ids) ORDER BY id FOR UPDATE",
                tenant().addValue("ids", installmentIds.toArray(UUID[]::new)),
                rs -> {});
    }

    /** New ones, or cancelled ones that come back; an active one of the same period is never touched. */
    public void insert(List<Installment> installments) {
        for (int i = 0; i < installments.size(); i += BATCH) {
            jdbc.batchUpdate(INSERT, parameters(installments.subList(i, Math.min(i + BATCH, installments.size()))));
        }
    }

    /** {@code 409 resource.conflict} when one changed since it was read. */
    public void update(List<Installment> installments) {
        for (int i = 0; i < installments.size(); i += BATCH) {
            int[] counts = jdbc.batchUpdate(
                    UPDATE, parameters(installments.subList(i, Math.min(i + BATCH, installments.size()))));
            if (Arrays.stream(counts).anyMatch(count -> count == 0)) {
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
        }
    }

    public void delete(Collection<UUID> installmentIds) {
        jdbc.update(
                "DELETE FROM installment WHERE tenant_id = :tenantId AND id = ANY (:ids) AND origin = 'PLAN'",
                tenant().addValue("ids", installmentIds.toArray(UUID[]::new)));
    }

    public void delete(Collection<UUID> studentIds, UUID academicYearId) {
        jdbc.update(
                "DELETE FROM installment WHERE tenant_id = :tenantId AND academic_year_id = :yearId"
                        + " AND origin = 'PLAN' AND student_id = ANY (:ids)",
                tenant().addValue("yearId", academicYearId).addValue("ids", studentIds.toArray(UUID[]::new)));
    }

    // ------------------------------------------------------------------------------------- opening balances (F-110)

    /** A debt from before the first month billed. */
    public record Opening(
            UUID studentId, UUID establishmentId, UUID academicYearId, LocalDate dueDate, BigDecimal amount) {}

    /**
     * New ones, other amounts, and removed ones that come back in their row; the date of a running one never moves. The
     * caller has taken away the money beyond a lower amount.
     */
    public void saveOpenings(List<Opening> openings) {
        UUID tenantId = tenantContext.requireTenant();
        UUID userId = user();
        jdbc.batchUpdate(
                SAVE_OPENING,
                openings.stream()
                        .map(item -> new MapSqlParameterSource("tenantId", tenantId)
                                .addValue("studentId", item.studentId())
                                .addValue("establishmentId", item.establishmentId())
                                .addValue("academicYearId", item.academicYearId())
                                .addValue("periodKey", OpeningBalances.PERIOD)
                                .addValue("dueDate", item.dueDate())
                                .addValue("amount", item.amount())
                                .addValue("userId", userId))
                        .toArray(SqlParameterSource[]::new));
    }

    /** By student: the opening balances owed here, removed ones too. */
    public Map<UUID, UUID> openings(UUID establishmentId, Collection<UUID> studentIds) {
        Map<UUID, UUID> ids = new HashMap<>();
        jdbc.query(
                "SELECT id, student_id FROM installment WHERE tenant_id = :tenantId AND origin = 'OPENING'"
                        + " AND establishment_id = :establishmentId AND student_id = ANY (:ids)",
                tenant().addValue("establishmentId", establishmentId).addValue("ids", studentIds.toArray(UUID[]::new)),
                rs -> {
                    ids.put(rs.getObject("student_id", UUID.class), rs.getObject("id", UUID.class));
                });
        return ids;
    }

    public void cancelOpenings(Collection<UUID> installmentIds) {
        jdbc.update(
                "UPDATE installment SET status = 'CANCELLED', cancel_reason = 'OPENING_REMOVED', updated_at = now(),"
                        + " updated_by = :userId, version = version + 1"
                        + " WHERE tenant_id = :tenantId AND id = ANY (:ids) AND origin = 'OPENING'",
                tenant().addValue("ids", installmentIds.toArray(UUID[]::new)).addValue("userId", user()));
    }

    /** With an enrollment made by mistake: nothing may keep the student (AC-17). */
    public void deleteRemovedOpenings(Collection<UUID> studentIds) {
        jdbc.update(
                "DELETE FROM installment WHERE tenant_id = :tenantId AND origin = 'OPENING' AND status = 'CANCELLED'"
                        + " AND student_id = ANY (:ids)",
                tenant().addValue("ids", studentIds.toArray(UUID[]::new)));
    }

    /** AC-3: a new due day of the plan, for what is not due yet. */
    public void moveDueDates(UUID feePlanId, LocalDate today) {
        jdbc.update(
                """
                UPDATE installment i
                   SET due_date = p.due_date, updated_at = now(), updated_by = :userId, version = i.version + 1
                  FROM fee f
                  JOIN fee_period p ON p.tenant_id = f.tenant_id AND p.fee_id = f.id
                 WHERE i.tenant_id = :tenantId AND f.tenant_id = :tenantId AND f.fee_plan_id = :planId
                   AND i.origin = 'PLAN'
                   AND i.fee_id = f.id AND i.period_key = p.period_key
                   AND i.due_date > :today AND p.due_date > :today AND i.due_date <> p.due_date
                """,
                tenant().addValue("planId", feePlanId).addValue("today", today).addValue("userId", user()));
    }

    /** One organization at a time gives sibling ranks (F-104 design, Discounts), until the end of the transaction. */
    public void lockRanks() {
        jdbc.query(
                "SELECT pg_advisory_xact_lock(hashtextextended('fee-rank:' || :tenant, 0))",
                new MapSqlParameterSource(
                        "tenant", tenantContext.requireTenant().toString()),
                rs -> {});
    }

    private SqlParameterSource[] parameters(List<Installment> installments) {
        UUID tenantId = tenantContext.requireTenant();
        UUID userId = user();
        return installments.stream()
                .map(i -> new MapSqlParameterSource()
                        .addValue("id", i.id())
                        .addValue("version", i.version())
                        .addValue("tenantId", tenantId)
                        .addValue("userId", userId)
                        .addValue("studentId", i.studentId())
                        .addValue("establishmentId", i.establishmentId())
                        .addValue("academicYearId", i.academicYearId())
                        .addValue("feeId", i.feeId())
                        .addValue("offeredLevelId", i.offeredLevelId())
                        .addValue("periodKey", i.periodKey())
                        .addValue("startDate", i.startDate())
                        .addValue("endDate", i.endDate())
                        .addValue("dueDate", i.dueDate())
                        .addValue("listAmount", i.listAmount())
                        .addValue(
                                "discountType",
                                i.discountType() == null
                                        ? null
                                        : i.discountType().name())
                        .addValue("discountRate", i.discountRate())
                        .addValue("discountAmount", i.discountAmount())
                        .addValue("amount", i.amount())
                        .addValue("corrected", i.corrected())
                        .addValue(
                                "cancelReason",
                                i.cancelReason() == null
                                        ? null
                                        : i.cancelReason().name()))
                .toArray(SqlParameterSource[]::new);
    }

    private MapSqlParameterSource owedParams() {
        return tenant().addValue("openingFr", OpeningBalances.NAME_FR).addValue("openingAr", OpeningBalances.NAME_AR);
    }

    private MapSqlParameterSource tenant() {
        return new MapSqlParameterSource("tenantId", tenantContext.requireTenant());
    }

    private UUID user() {
        return tenantContext.currentUserId().orElse(null);
    }

    private static OwedInstallment mapOwed(ResultSet rs, int row) throws SQLException {
        String kind = rs.getString("kind");
        return new OwedInstallment(
                rs.getObject("id", UUID.class),
                rs.getObject("student_id", UUID.class),
                rs.getObject("academic_year_id", UUID.class),
                rs.getObject("fee_id", UUID.class),
                kind == null ? null : FeeKind.valueOf(kind),
                rs.getInt("sort_order"),
                rs.getString("name_fr"),
                rs.getString("name_ar"),
                rs.getString("period_key"),
                rs.getObject("start_date", LocalDate.class),
                rs.getObject("due_date", LocalDate.class),
                rs.getBigDecimal("amount"));
    }

    private static Installment map(ResultSet rs, int row) throws SQLException {
        String type = rs.getString("discount_type");
        String reason = rs.getString("cancel_reason");
        return new Installment(
                rs.getObject("id", UUID.class),
                rs.getLong("version"),
                rs.getObject("student_id", UUID.class),
                rs.getObject("establishment_id", UUID.class),
                rs.getObject("academic_year_id", UUID.class),
                rs.getObject("fee_id", UUID.class),
                rs.getObject("offered_level_id", UUID.class),
                rs.getString("period_key"),
                rs.getObject("start_date", LocalDate.class),
                rs.getObject("end_date", LocalDate.class),
                rs.getObject("due_date", LocalDate.class),
                rs.getBigDecimal("list_amount"),
                type == null ? null : DiscountType.valueOf(type),
                rs.getBigDecimal("discount_rate"),
                rs.getBigDecimal("discount_amount"),
                rs.getBigDecimal("amount"),
                rs.getBoolean("corrected"),
                reason == null ? null : CancelReason.valueOf(reason));
    }
}
