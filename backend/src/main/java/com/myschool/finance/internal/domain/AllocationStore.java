package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Which means pays which installment (F-105, ADR-0019): the lines of {@code payment_allocation}, and the sums made from
 * them. Installments and payments of any origin: an opening balance is paid, and money paid ahead gives, like the
 * others (F-110). Plain SQL: Hibernate's tenant filter does not apply, so every statement filters {@code tenant_id} itself,
 * besides RLS. Runs in the caller's transaction (required). Flush the entities before.
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class AllocationStore {

    /**
     * A line to write.
     *
     * @param creditUseId null = shared when the payment was recorded
     * @param replacesId the released line whose rest it holds
     */
    public record NewLine(
            UUID meansId,
            UUID installmentId,
            BigDecimal amount,
            @Nullable UUID creditUseId,
            @Nullable UUID replacesId,
            UUID studentId,
            String feeNameFr,
            @Nullable String feeNameAr,
            String periodKey,
            LocalDate dueDate) {}

    /**
     * A line as it is now.
     *
     * @param installmentId null once the installment was deleted (AC-34)
     * @param installmentAmount amount of the installment today
     * @param releaseReason null = live
     * @param createdAt the same for every line written in one action
     */
    public record Line(
            UUID id,
            UUID meansId,
            @Nullable UUID installmentId,
            @Nullable BigDecimal installmentAmount,
            BigDecimal amount,
            @Nullable UUID creditUseId,
            @Nullable String releaseReason,
            @Nullable Instant releasedAt,
            @Nullable UUID releasedBy,
            @Nullable UUID replacesId,
            Instant createdAt,
            UUID studentId,
            String feeNameFr,
            @Nullable String feeNameAr,
            String periodKey,
            LocalDate dueDate) {

        public boolean live() {
            return releaseReason == null;
        }
    }

    /** Live amounts on one installment. Covered = a cheque or a traite not cleared yet. */
    public record Received(BigDecimal paid, BigDecimal byCheque, BigDecimal byBill) {

        public BigDecimal covered() {
            return byCheque.add(byBill);
        }

        public BigDecimal total() {
            return paid.add(covered());
        }

        public static final Received NOTHING =
                new Received(BigDecimal.ZERO.setScale(3), BigDecimal.ZERO.setScale(3), BigDecimal.ZERO.setScale(3));
    }

    /**
     * A live means, with what is still free on it: credit (AC-24).
     *
     * @param cashed cash, transfer or cleared cheque
     */
    public record Source(
            UUID meansId,
            UUID familyId,
            PaymentMeans.Method method,
            boolean cashed,
            @Nullable LocalDate date,
            Instant recordedAt,
            int lineNo,
            BigDecimal free) {

        public Source withFree(BigDecimal other) {
            return new Source(meansId, familyId, method, cashed, date, recordedAt, lineNo, other);
        }
    }

    /** A live line and its means, {@code source.free()} not calculated: zero. */
    public record Held(Line line, Source source) {}

    private static final String INSERT = """
            INSERT INTO payment_allocation (tenant_id, establishment_id, payment_means_id, installment_id, amount, origin,
                                            credit_use_id, replaces_id, student_id, fee_name_fr, fee_name_ar, period_key, due_date,
                                            created_by, updated_by)
            VALUES (:tenantId, :establishmentId, :meansId, :installmentId, :amount, :origin, :creditUseId, :replacesId, :studentId,
                    :feeNameFr, :feeNameAr, :periodKey, :dueDate, :userId, :userId)
            """;

    /** Of a live means {@code m}: amount, less its live lines, less what was refunded from it. */
    private static final String FREE = "m.amount"
            + " - COALESCE((SELECT sum(a.amount) FROM payment_allocation a WHERE a.tenant_id = m.tenant_id"
            + " AND a.payment_means_id = m.id AND a.released_at IS NULL), 0)"
            + " - COALESCE((SELECT sum(l.amount) FROM refund_line l JOIN refund r ON r.tenant_id = l.tenant_id"
            + " AND r.id = l.refund_id WHERE l.tenant_id = m.tenant_id AND l.payment_means_id = m.id"
            + " AND r.cancelled_at IS NULL), 0)";

    /** Of any origin: money paid ahead gives credit too. */
    private static final String LIVE_MEANS = " FROM payment p JOIN payment_means m ON m.tenant_id = p.tenant_id"
            + " AND m.payment_id = p.id WHERE p.tenant_id = :tenantId AND p.establishment_id = :establishmentId"
            + " AND p.cancelled_at IS NULL AND (m.status IS NULL OR m.status IN ('RECEIVED', 'CLEARED'))";

    /** On installments of any origin. */
    private static final String LINES = "SELECT a.*, i.amount AS installment_amount FROM payment_allocation a"
            + " LEFT JOIN installment i ON i.tenant_id = a.tenant_id AND i.id = a.installment_id"
            + " WHERE a.tenant_id = :tenantId";

    private final NamedParameterJdbcOperations jdbc;
    private final TenantContext tenantContext;

    // ------------------------------------------------------------------------------------- locks

    /**
     * "Money of the family": one money action at a time for a family in an establishment, until the end of the
     * transaction. Taken before any row (F-105 design, "Locks and concurrency").
     */
    public void lockMoneyOfFamily(UUID establishmentId, UUID familyId) {
        jdbc.query(
                "SELECT pg_advisory_xact_lock(hashtextextended('family-money:' || :key, 0))",
                new MapSqlParameterSource(
                        "key", tenantContext.requireTenant() + ":" + establishmentId + ":" + familyId),
                rs -> {});
    }

    /** The same for many families in one statement, in the order given: by id. */
    public void lockMoneyOfFamilies(UUID establishmentId, Collection<UUID> sortedFamilyIds) {
        jdbc.query(
                "SELECT pg_advisory_xact_lock(hashtextextended('family-money:' || :key || family.id, 0))"
                        + " FROM unnest(:ids::uuid[]) WITH ORDINALITY AS family (id, n) ORDER BY family.n",
                new MapSqlParameterSource("key", tenantContext.requireTenant() + ":" + establishmentId + ":")
                        .addValue("ids", array(sortedFamilyIds)),
                rs -> {});
    }

    /** By id, after the installments. */
    public void lockMeans(Collection<UUID> meansIds) {
        jdbc.query(
                "SELECT id FROM payment_means WHERE tenant_id = :tenantId AND id = ANY (:ids) ORDER BY id FOR UPDATE",
                tenant().addValue("ids", array(meansIds)),
                rs -> {});
    }

    /** The means with a live line on these installments, by id. */
    public void lockMeansOn(Collection<UUID> installmentIds) {
        jdbc.query(
                "SELECT m.id FROM payment_means m WHERE m.tenant_id = :tenantId AND m.id IN (SELECT a.payment_means_id"
                        + " FROM payment_allocation a WHERE a.tenant_id = :tenantId AND a.installment_id = ANY (:ids)"
                        + " AND a.released_at IS NULL) ORDER BY m.id FOR UPDATE",
                tenant().addValue("ids", array(installmentIds)),
                rs -> {});
    }

    // ------------------------------------------------------------------------------------- write

    public void insert(UUID establishmentId, List<NewLine> lines) {
        UUID tenantId = tenantContext.requireTenant();
        UUID userId = tenantContext.currentUserId().orElse(null);
        jdbc.batchUpdate(
                INSERT,
                lines.stream()
                        .map(line -> new MapSqlParameterSource()
                                .addValue("tenantId", tenantId)
                                .addValue("userId", userId)
                                .addValue("establishmentId", establishmentId)
                                .addValue("meansId", line.meansId())
                                .addValue("installmentId", line.installmentId())
                                .addValue("amount", line.amount())
                                .addValue("origin", line.creditUseId() == null ? "PAYMENT" : "CREDIT")
                                .addValue("creditUseId", line.creditUseId())
                                .addValue("replacesId", line.replacesId())
                                .addValue("studentId", line.studentId())
                                .addValue("feeNameFr", line.feeNameFr())
                                .addValue("feeNameAr", line.feeNameAr())
                                .addValue("periodKey", line.periodKey())
                                .addValue("dueDate", line.dueDate()))
                        .toArray(SqlParameterSource[]::new));
    }

    /** Takes these live lines away from their installments. {@code 409 resource.conflict} when one is not live. */
    public void release(Collection<UUID> lineIds, String reason, Instant at) {
        int released = lineIds.isEmpty()
                ? 0
                : jdbc.update(
                        "UPDATE payment_allocation SET released_at = :at, released_by = :userId, release_reason = :reason,"
                                + " updated_at = now(), updated_by = :userId, version = version + 1"
                                + " WHERE tenant_id = :tenantId AND id = ANY (:ids) AND released_at IS NULL",
                        tenant().addValue("ids", array(lineIds))
                                .addValue("at", at.atOffset(ZoneOffset.UTC))
                                .addValue(
                                        "userId", tenantContext.currentUserId().orElseThrow())
                                .addValue("reason", reason));
        if (released != lineIds.size()) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
    }

    /**
     * The payments of these means changed: whoever looks at them must read them again. Locked by id, of any
     * origin.
     */
    public void touchPayments(Collection<UUID> meansIds) {
        jdbc.query(
                "SELECT id FROM payment WHERE tenant_id = :tenantId AND id IN (SELECT payment_id FROM payment_means"
                        + " WHERE tenant_id = :tenantId AND id = ANY (:ids)) ORDER BY id FOR NO KEY UPDATE",
                tenant().addValue("ids", array(meansIds)),
                rs -> {});
        jdbc.update(
                "UPDATE payment SET version = version + 1, updated_at = now(), updated_by = :userId"
                        + " WHERE tenant_id = :tenantId AND id IN (SELECT payment_id FROM payment_means"
                        + " WHERE tenant_id = :tenantId AND id = ANY (:ids))",
                tenant().addValue("ids", array(meansIds))
                        .addValue("userId", tenantContext.currentUserId().orElse(null)));
    }

    // ------------------------------------------------------------------------------------- read

    /** AC-28: the installments with any live amount: a part, a received cheque, used credit. */
    public Set<UUID> withLiveAmount(Collection<UUID> installmentIds) {
        return installmentIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        "SELECT DISTINCT installment_id FROM payment_allocation WHERE tenant_id = :tenantId"
                                + " AND installment_id = ANY (:ids) AND released_at IS NULL",
                        tenant().addValue("ids", array(installmentIds)),
                        UUID.class));
    }

    /** By installment; one without any live amount is missing. */
    public Map<UUID, Received> received(Collection<UUID> installmentIds) {
        Map<UUID, Received> amounts = new HashMap<>();
        if (!installmentIds.isEmpty()) {
            jdbc.query("""
                    SELECT a.installment_id,
                           COALESCE(sum(a.amount) FILTER (WHERE m.status IS DISTINCT FROM 'RECEIVED'), 0) AS paid,
                           COALESCE(sum(a.amount) FILTER (WHERE m.status = 'RECEIVED' AND m.method = 'CHEQUE'), 0)
                               AS by_cheque,
                           COALESCE(sum(a.amount) FILTER (WHERE m.status = 'RECEIVED' AND m.method <> 'CHEQUE'), 0)
                               AS by_bill
                      FROM payment_allocation a
                      JOIN payment_means m ON m.tenant_id = a.tenant_id AND m.id = a.payment_means_id
                     WHERE a.tenant_id = :tenantId AND a.installment_id = ANY (:ids) AND a.released_at IS NULL
                     GROUP BY a.installment_id
                    """, tenant().addValue("ids", array(installmentIds)), rs -> {
                amounts.put(
                        rs.getObject("installment_id", UUID.class),
                        new Received(money(rs, "paid"), money(rs, "by_cheque"), money(rs, "by_bill")));
            });
        }
        return amounts;
    }

    /** Live means of the payments these families made here, oldest payment first; those without credit too. */
    public List<Source> sources(UUID establishmentId, Collection<UUID> familyIds) {
        return familyIds.isEmpty()
                ? List.of()
                : jdbc.query(
                        "SELECT m.id, p.family_id, m.method, m.status, m.means_date, m.line_no, p.recorded_at, " + FREE
                                + " AS free" + LIVE_MEANS
                                + " AND p.family_id = ANY (:ids) ORDER BY p.recorded_at, p.id, m.line_no",
                        tenant().addValue("establishmentId", establishmentId).addValue("ids", array(familyIds)),
                        (rs, row) -> new Source(
                                rs.getObject("id", UUID.class),
                                rs.getObject("family_id", UUID.class),
                                PaymentMeans.Method.valueOf(rs.getString("method")),
                                !"RECEIVED".equals(rs.getString("status")),
                                rs.getObject("means_date", LocalDate.class),
                                rs.getObject("recorded_at", OffsetDateTime.class)
                                        .toInstant(),
                                rs.getInt("line_no"),
                                money(rs, "free")));
    }

    /** Lines of these means, released ones included, in the order of the proposal (AC-7). */
    public List<Line> ofMeans(Collection<UUID> meansIds) {
        return meansIds.isEmpty()
                ? List.of()
                : jdbc.query(
                        LINES + " AND a.payment_means_id = ANY (:ids) ORDER BY a.due_date, a.created_at, a.id",
                        tenant().addValue("ids", array(meansIds)),
                        AllocationStore::line);
    }

    /** The means that pay these installments, or paid them until they were rejected or returned. */
    public Set<UUID> meansOn(Collection<UUID> installmentIds) {
        return installmentIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        "SELECT DISTINCT payment_means_id FROM payment_allocation WHERE tenant_id = :tenantId"
                                + " AND installment_id = ANY (:ids) AND (released_at IS NULL"
                                + " OR release_reason IN ('MEANS_REJECTED', 'MEANS_RETURNED'))",
                        tenant().addValue("ids", array(installmentIds)),
                        UUID.class));
    }

    /** Live lines on these installments, whoever paid; of any origin. */
    public List<Held> heldBy(Collection<UUID> installmentIds) {
        return installmentIds.isEmpty()
                ? List.of()
                : jdbc.query(
                        "SELECT a.*, i.amount AS installment_amount, p.family_id, p.recorded_at, m.method, m.status,"
                                + " m.means_date, m.line_no FROM payment_allocation a"
                                + " JOIN installment i ON i.tenant_id = a.tenant_id AND i.id = a.installment_id"
                                + " JOIN payment_means m ON m.tenant_id = a.tenant_id AND m.id = a.payment_means_id"
                                + " JOIN payment p ON p.tenant_id = m.tenant_id AND p.id = m.payment_id"
                                + " WHERE a.tenant_id = :tenantId AND a.installment_id = ANY (:ids)"
                                + " AND a.released_at IS NULL ORDER BY a.created_at, a.id",
                        tenant().addValue("ids", array(installmentIds)),
                        (rs, row) -> new Held(
                                line(rs, row),
                                new Source(
                                        rs.getObject("payment_means_id", UUID.class),
                                        rs.getObject("family_id", UUID.class),
                                        PaymentMeans.Method.valueOf(rs.getString("method")),
                                        !"RECEIVED".equals(rs.getString("status")),
                                        rs.getObject("means_date", LocalDate.class),
                                        instant(rs, "recorded_at"),
                                        rs.getInt("line_no"),
                                        BigDecimal.ZERO.setScale(3))));
    }

    /** Live lines of a use of credit, on every means it took from. */
    public List<Line> liveOfUse(UUID creditUseId) {
        return jdbc.query(
                LINES
                        + " AND a.credit_use_id = :useId AND a.released_at IS NULL ORDER BY a.due_date, a.created_at, a.id",
                tenant().addValue("useId", creditUseId),
                AllocationStore::line);
    }

    /** Those of these uses that were undone. */
    public Set<UUID> undoneUses(Collection<UUID> creditUseIds) {
        return creditUseIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        "SELECT id FROM credit_use WHERE tenant_id = :tenantId AND id = ANY (:ids)"
                                + " AND undone_at IS NOT NULL",
                        tenant().addValue("ids", array(creditUseIds)),
                        UUID.class));
    }

    /** Those of these uses with a live line. */
    public Set<UUID> usesWithLiveLines(Collection<UUID> creditUseIds) {
        return creditUseIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        "SELECT DISTINCT credit_use_id FROM payment_allocation WHERE tenant_id = :tenantId"
                                + " AND credit_use_id = ANY (:ids) AND released_at IS NULL",
                        tenant().addValue("ids", array(creditUseIds)),
                        UUID.class));
    }

    /** Credit that this payment left pays something now (F-106 AC-53). */
    public boolean paysByCredit(UUID paymentId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM payment_allocation a"
                        + " JOIN payment_means m ON m.tenant_id = a.tenant_id AND m.id = a.payment_means_id"
                        + " WHERE a.tenant_id = :tenantId AND m.payment_id = :paymentId"
                        + " AND a.credit_use_id IS NOT NULL AND a.released_at IS NULL)",
                tenant().addValue("paymentId", paymentId),
                Boolean.class));
    }

    /** Those of these means that a refund took from, unless it was cancelled. */
    public Set<UUID> refunded(Collection<UUID> meansIds) {
        return meansIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        "SELECT DISTINCT l.payment_means_id FROM refund_line l JOIN refund r"
                                + " ON r.tenant_id = l.tenant_id AND r.id = l.refund_id WHERE l.tenant_id = :tenantId"
                                + " AND l.payment_means_id = ANY (:ids) AND r.cancelled_at IS NULL",
                        tenant().addValue("ids", array(meansIds)),
                        UUID.class));
    }

    /** Those of these families with credit in the establishment. */
    public Set<UUID> familiesWithCredit(UUID establishmentId, Collection<UUID> familyIds) {
        return familyIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        "SELECT DISTINCT p.family_id" + LIVE_MEANS + " AND p.family_id = ANY (:ids) AND " + FREE
                                + " > 0",
                        tenant().addValue("establishmentId", establishmentId).addValue("ids", array(familyIds)),
                        UUID.class));
    }

    /**
     * Those of these students with something left to pay in the establishment, in any school year; of any
     * origin.
     */
    public Set<UUID> studentsOwing(UUID establishmentId, Collection<UUID> studentIds) {
        return studentIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbc.queryForList(
                        """
                SELECT DISTINCT i.student_id
                  FROM installment i
                 WHERE i.tenant_id = :tenantId AND i.establishment_id = :establishmentId AND i.status = 'ACTIVE'
                   AND i.student_id = ANY (:ids)
                   AND i.amount > COALESCE((SELECT sum(a.amount) FROM payment_allocation a
                                             WHERE a.tenant_id = i.tenant_id AND a.installment_id = i.id
                                               AND a.released_at IS NULL), 0)
                """,
                        tenant().addValue("establishmentId", establishmentId).addValue("ids", array(studentIds)),
                        UUID.class));
    }

    private static Line line(ResultSet rs, int row) throws SQLException {
        return new Line(
                rs.getObject("id", UUID.class),
                rs.getObject("payment_means_id", UUID.class),
                rs.getObject("installment_id", UUID.class),
                rs.getBigDecimal("installment_amount"),
                rs.getBigDecimal("amount"),
                rs.getObject("credit_use_id", UUID.class),
                rs.getString("release_reason"),
                instant(rs, "released_at"),
                rs.getObject("released_by", UUID.class),
                rs.getObject("replaces_id", UUID.class),
                instant(rs, "created_at"),
                rs.getObject("student_id", UUID.class),
                rs.getString("fee_name_fr"),
                rs.getString("fee_name_ar"),
                rs.getString("period_key"),
                rs.getObject("due_date", LocalDate.class));
    }

    private static @Nullable Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime at = rs.getObject(column, OffsetDateTime.class);
        return at == null ? null : at.toInstant();
    }

    /** {@code COALESCE(…, 0)} has no scale. */
    private static BigDecimal money(ResultSet rs, String column) throws SQLException {
        return rs.getBigDecimal(column).setScale(3);
    }

    private MapSqlParameterSource tenant() {
        return new MapSqlParameterSource("tenantId", tenantContext.requireTenant());
    }

    private static UUID[] array(Collection<UUID> ids) {
        return ids.toArray(UUID[]::new);
    }
}
