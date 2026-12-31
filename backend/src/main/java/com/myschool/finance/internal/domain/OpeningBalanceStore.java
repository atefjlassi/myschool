package com.myschool.finance.internal.domain;

import com.myschool.finance.internal.domain.OpeningBalances.Kind;
import com.myschool.finance.internal.domain.OpeningBalances.Source;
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
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the opening balance of each student is now, and its history (F-110, ADR-0030). The amount is read from the
 * installment or the payment behind it. Plain SQL: every statement filters {@code tenant_id} itself, besides RLS. Runs
 * in the caller's transaction (required).
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class OpeningBalanceStore {

    /**
     * A balance as it is now; removed when {@code kind} is null.
     *
     * @param dueDate of a debt
     * @param meansId the one means of the money paid ahead
     * @param payerFamilyId the family that paid ahead: it stays the same when the student moves (AC-16)
     */
    public record Balance(
            UUID id,
            UUID studentId,
            long version,
            @Nullable Kind kind,
            @Nullable UUID installmentId,
            @Nullable UUID paymentId,
            @Nullable UUID meansId,
            @Nullable UUID payerFamilyId,
            @Nullable BigDecimal amount,
            @Nullable LocalDate dueDate,
            Instant changedAt,
            @Nullable UUID changedBy) {

        public boolean is(@Nullable Kind otherKind, @Nullable BigDecimal otherAmount) {
            return kind == otherKind && (kind == null || (otherAmount != null && amount.compareTo(otherAmount) == 0));
        }
    }

    /**
     * What to write for one student, and the line of the history.
     *
     * @param before null = the first one
     * @param kind null = removed
     */
    public record Change(
            UUID studentId,
            @Nullable Balance before,
            @Nullable Kind kind,
            @Nullable BigDecimal amount,
            @Nullable UUID installmentId,
            @Nullable UUID paymentId) {}

    /** One line of the history. */
    public record Past(
            UUID studentId,
            Instant at,
            @Nullable UUID by,
            Source source,
            @Nullable Kind kindBefore,
            @Nullable BigDecimal amountBefore,
            @Nullable Kind kindAfter,
            @Nullable BigDecimal amountAfter) {}

    public record History(List<Past> content, long total) {}

    /** Whatever the {@code origin}: the link of a balance is always to an opening row. */
    private static final String BALANCES = "SELECT b.id, b.student_id, b.version, b.kind, b.installment_id,"
            + " b.payment_id, m.id AS means_id, p.family_id, COALESCE(i.amount, p.total) AS amount, i.due_date,"
            + " b.changed_at, b.updated_by FROM opening_balance b"
            + " LEFT JOIN installment i ON i.tenant_id = b.tenant_id AND i.id = b.installment_id"
            + " LEFT JOIN payment p ON p.tenant_id = b.tenant_id AND p.id = b.payment_id"
            + " LEFT JOIN payment_means m ON m.tenant_id = p.tenant_id AND m.payment_id = p.id"
            + " WHERE b.tenant_id = :tenantId AND b.establishment_id = :establishmentId";

    private static final String INSERT = """
            INSERT INTO opening_balance (tenant_id, student_id, establishment_id, kind, installment_id, payment_id,
                                         changed_at, created_by, updated_by)
            VALUES (:tenantId, :studentId, :establishmentId, :kind, :installmentId, :paymentId, :at, :userId, :userId)
            """;

    private static final String UPDATE = """
            UPDATE opening_balance
               SET kind = :kind, installment_id = :installmentId, payment_id = :paymentId, changed_at = :at,
                   updated_at = now(), updated_by = :userId, version = version + 1
             WHERE tenant_id = :tenantId AND id = :id AND version = :version
            """;

    private static final String INSERT_CHANGE = """
            INSERT INTO opening_balance_change (tenant_id, opening_balance_id, kind_before, amount_before, kind_after,
                                                amount_after, source, changed_at, created_by, updated_by)
            SELECT b.tenant_id, b.id, :kindBefore::varchar, :amountBefore::numeric, :kind::varchar, :amount::numeric,
                   :source::varchar, :at::timestamptz, :userId::uuid, :userId::uuid
              FROM opening_balance b
             WHERE b.tenant_id = :tenantId AND b.student_id = :studentId AND b.establishment_id = :establishmentId
            """;

    private final NamedParameterJdbcOperations jdbc;
    private final TenantContext tenantContext;

    // ------------------------------------------------------------------------------------- read

    /** Of these students, by student: removed ones too. */
    public Map<UUID, Balance> of(UUID establishmentId, Collection<UUID> studentIds) {
        return studentIds.isEmpty()
                ? Map.of()
                : byStudent(jdbc.query(
                        BALANCES + " AND b.student_id = ANY (:ids)",
                        params(establishmentId).addValue("ids", array(studentIds)),
                        OpeningBalanceStore::map));
    }

    public Optional<Balance> of(UUID establishmentId, UUID studentId) {
        return Optional.ofNullable(of(establishmentId, List.of(studentId)).get(studentId));
    }

    /** Of everybody, by student: removed ones too. */
    public Map<UUID, Balance> all(UUID establishmentId) {
        return byStudent(jdbc.query(BALANCES, params(establishmentId), OpeningBalanceStore::map));
    }

    private static Map<UUID, Balance> byStudent(List<Balance> balances) {
        return balances.stream().collect(Collectors.toMap(Balance::studentId, Function.identity()));
    }

    /** One of these students has a balance here (AC-17). */
    public boolean any(UUID establishmentId, Collection<UUID> studentIds) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM opening_balance WHERE tenant_id = :tenantId"
                        + " AND establishment_id = :establishmentId AND student_id = ANY (:ids) AND kind IS NOT NULL)",
                params(establishmentId).addValue("ids", array(studentIds)),
                Boolean.class));
    }

    /**
     * Most recent first.
     *
     * @param studentIds null = everybody
     */
    public History history(UUID establishmentId, @Nullable Set<UUID> studentIds, int page, int size) {
        String from = " FROM opening_balance_change c JOIN opening_balance b ON b.tenant_id = c.tenant_id"
                + " AND b.id = c.opening_balance_id WHERE c.tenant_id = :tenantId"
                + " AND b.establishment_id = :establishmentId"
                + (studentIds == null ? "" : " AND b.student_id = ANY (:ids)");
        MapSqlParameterSource params =
                params(establishmentId).addValue("limit", size).addValue("offset", (long) page * size);
        if (studentIds != null) {
            params.addValue("ids", array(studentIds));
        }
        long total = jdbc.queryForObject("SELECT count(*)" + from, params, Long.class);
        return new History(
                jdbc.query(
                        "SELECT b.student_id, c.changed_at, c.created_by, c.source, c.kind_before, c.amount_before,"
                                + " c.kind_after, c.amount_after" + from
                                + " ORDER BY c.changed_at DESC, c.id DESC LIMIT :limit OFFSET :offset",
                        params,
                        (rs, row) -> new Past(
                                rs.getObject("student_id", UUID.class),
                                instant(rs, "changed_at"),
                                rs.getObject("created_by", UUID.class),
                                Source.valueOf(rs.getString("source")),
                                kind(rs, "kind_before"),
                                rs.getBigDecimal("amount_before"),
                                kind(rs, "kind_after"),
                                rs.getBigDecimal("amount_after"))),
                total);
    }

    // ------------------------------------------------------------------------------------- write

    /** Each student once. {@code 409 resource.conflict} when one changed since it was read. */
    public void save(UUID establishmentId, List<Change> changes, Source source, Instant at) {
        Map<Boolean, List<Change>> known =
                changes.stream().collect(Collectors.partitioningBy(change -> change.before() != null));
        batch(INSERT, establishmentId, known.get(false), source, at);
        if (Arrays.stream(batch(UPDATE, establishmentId, known.get(true), source, at))
                .anyMatch(count -> count == 0)) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        batch(INSERT_CHANGE, establishmentId, changes, source, at);
    }

    private int[] batch(String sql, UUID establishmentId, List<Change> changes, Source source, Instant at) {
        UUID userId = tenantContext.currentUserId().orElse(null);
        return changes.isEmpty()
                ? new int[0]
                : jdbc.batchUpdate(
                        sql,
                        changes.stream()
                                .map(change -> {
                                    Balance before = change.before();
                                    return params(establishmentId)
                                            .addValue("id", before == null ? null : before.id())
                                            .addValue("version", before == null ? null : before.version())
                                            .addValue("studentId", change.studentId())
                                            .addValue("kind", name(change.kind()))
                                            .addValue("amount", change.amount())
                                            .addValue("installmentId", change.installmentId())
                                            .addValue("paymentId", change.paymentId())
                                            .addValue("kindBefore", before == null ? null : name(before.kind()))
                                            .addValue("amountBefore", before == null ? null : before.amount())
                                            .addValue("source", source.name())
                                            .addValue("at", at.atOffset(ZoneOffset.UTC))
                                            .addValue("userId", userId);
                                })
                                .toArray(SqlParameterSource[]::new));
    }

    /**
     * Money paid ahead that is changed or removed: its payments of {@code origin = 'OPENING'} are cancelled. No text of
     * a user: the history of the balance says who and when.
     */
    public void cancelPayments(Collection<UUID> paymentIds, Instant at, LocalDate day) {
        int cancelled = paymentIds.isEmpty()
                ? 0
                : jdbc.update(
                        "UPDATE payment SET cancelled_at = :at, cancelled_on = :day, cancelled_by = :userId,"
                                + " cancel_reason = 'OPENING_BALANCE', updated_at = now(), updated_by = :userId,"
                                + " version = version + 1 WHERE tenant_id = :tenantId AND id = ANY (:ids)"
                                + " AND origin = 'OPENING' AND cancelled_at IS NULL",
                        new MapSqlParameterSource("tenantId", tenantContext.requireTenant())
                                .addValue("ids", array(paymentIds))
                                .addValue("at", at.atOffset(ZoneOffset.UTC))
                                .addValue("day", day)
                                .addValue(
                                        "userId", tenantContext.currentUserId().orElseThrow()));
        if (cancelled != paymentIds.size()) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
    }

    /**
     * Removed balances and their history, with an enrollment made by mistake: nothing may keep the student (AC-17). The
     * audit events stay.
     */
    public void deleteRemoved(Collection<UUID> studentIds) {
        jdbc.update(
                "DELETE FROM opening_balance WHERE tenant_id = :tenantId AND student_id = ANY (:ids) AND kind IS NULL",
                new MapSqlParameterSource("tenantId", tenantContext.requireTenant())
                        .addValue("ids", array(studentIds)));
    }

    // ------------------------------------------------------------------------------------- helpers

    private static Balance map(ResultSet rs, int row) throws SQLException {
        return new Balance(
                rs.getObject("id", UUID.class),
                rs.getObject("student_id", UUID.class),
                rs.getLong("version"),
                kind(rs, "kind"),
                rs.getObject("installment_id", UUID.class),
                rs.getObject("payment_id", UUID.class),
                rs.getObject("means_id", UUID.class),
                rs.getObject("family_id", UUID.class),
                rs.getBigDecimal("amount"),
                rs.getObject("due_date", LocalDate.class),
                instant(rs, "changed_at"),
                rs.getObject("updated_by", UUID.class));
    }

    private static @Nullable Kind kind(ResultSet rs, String column) throws SQLException {
        String kind = rs.getString(column);
        return kind == null ? null : Kind.valueOf(kind);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        return rs.getObject(column, OffsetDateTime.class).toInstant();
    }

    private static @Nullable String name(@Nullable Enum<?> value) {
        return value == null ? null : value.name();
    }

    private MapSqlParameterSource params(UUID establishmentId) {
        return new MapSqlParameterSource("tenantId", tenantContext.requireTenant())
                .addValue("establishmentId", establishmentId);
    }

    private static UUID[] array(Collection<UUID> ids) {
        return ids.toArray(UUID[]::new);
    }
}
