package com.myschool.shared.persistence;

import com.myschool.shared.tenant.TenantMissingException;
import com.myschool.shared.tenant.TenantScope;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * "Is this row referenced by another record?" (F-102 design 6.9, AC-23) read from the database catalogue:
 * every foreign key whose referenced column is {@code <table>.id}, in any table of the {@code public}
 * schema, minus the tables of the caller's own aggregate ({@code ignoredTables}). Tables added later (F-103
 * enrollment, F-104 subscriptions, …) are covered without any SPI to forget. Import batch history (jsonb
 * ids) and audit rows have no foreign key, hence are never references.
 *
 * <p>Gives the friendly {@code 409 …inUse} before trying; the {@code RESTRICT}/{@code NO ACTION} foreign
 * key stays the backstop for races ({@code 23503}, {@link DataIntegrity}). One {@code SELECT EXISTS} per
 * referencing table, filtered by the current tenant (and RLS). The catalogue is read on each call (deletes
 * are rare; a cache would miss tables created after startup).
 */
@Component
@RequiredArgsConstructor
public class ReferenceProbe {

    private static final Pattern IDENTIFIER = Pattern.compile("^[a-z_][a-z0-9_]{0,62}$");

    /** Referencing (table, column) pairs of every FK pointing at {@code <table>.id}; names quoted. */
    private static final String REFERENCES = """
            SELECT DISTINCT cl.relname AS referencing_table,
                   quote_ident(cl.relname) AS quoted_table,
                   quote_ident(ca.attname) AS quoted_column,
                   EXISTS (SELECT 1 FROM pg_attribute t
                            WHERE t.attrelid = c.conrelid AND t.attname = 'tenant_id' AND NOT t.attisdropped)
                       AS has_tenant
              FROM pg_constraint c
              JOIN pg_class cl ON cl.oid = c.conrelid
             CROSS JOIN LATERAL unnest(c.conkey, c.confkey) AS k(child_attnum, parent_attnum)
              JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = k.parent_attnum AND pa.attname = 'id'
              JOIN pg_attribute ca ON ca.attrelid = c.conrelid AND ca.attnum = k.child_attnum
             WHERE c.contype = 'f'
               AND c.connamespace = 'public'::regnamespace
               AND c.confrelid = CAST(:table AS regclass)
             ORDER BY cl.relname
            """;

    /** One foreign key column referencing {@code <table>.id}. */
    public record Reference(String table, String quotedTable, String quotedColumn, boolean tenantOwned) {}

    private final JdbcClient jdbcClient;

    /** Foreign-key columns referencing {@code table.id}, except those of {@code ignoredTables}. */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Reference> references(String table, Collection<String> ignoredTables) {
        requireIdentifier(table);
        Set<String> ignored = Set.copyOf(ignoredTables);
        return jdbcClient
                .sql(REFERENCES)
                .param("table", "public." + table)
                .query((rs, n) -> new Reference(
                        rs.getString("referencing_table"),
                        rs.getString("quoted_table"),
                        rs.getString("quoted_column"),
                        rs.getBoolean("has_tenant")))
                .list()
                .stream()
                .filter(reference -> !ignored.contains(reference.table()))
                .toList();
    }

    /**
     * True when a row of another table (outside {@code ignoredTables}) of the current tenant references
     * {@code table.id = id}. Runs in the caller's transaction (required).
     *
     * @throws TenantMissingException when no tenant is bound
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean isReferenced(String table, UUID id, Collection<String> ignoredTables) {
        TenantScope scope = TenantContextHolder.get();
        if (scope == null || scope.tenantId() == null) {
            throw new TenantMissingException();
        }
        for (Reference reference : references(table, ignoredTables)) {
            String sql = "SELECT EXISTS (SELECT 1 FROM " + reference.quotedTable() + " WHERE "
                    + reference.quotedColumn() + " = :id"
                    + (reference.tenantOwned() ? " AND tenant_id = :tenantId" : "") + ")";
            var statement = jdbcClient.sql(sql).param("id", id);
            if (reference.tenantOwned()) {
                statement = statement.param("tenantId", scope.tenantId());
            }
            if (Boolean.TRUE.equals(statement.query(Boolean.class).single())) {
                return true;
            }
        }
        return false;
    }

    /** Those of {@code ids} for which {@link #isReferenced} is true, with one statement per referencing table. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> referenced(String table, Collection<UUID> ids, Collection<String> ignoredTables) {
        TenantScope scope = TenantContextHolder.get();
        if (scope == null || scope.tenantId() == null) {
            throw new TenantMissingException();
        }
        Set<UUID> found = new HashSet<>();
        if (ids.isEmpty()) {
            return found;
        }
        for (Reference reference : references(table, ignoredTables)) {
            var statement = jdbcClient
                    .sql("SELECT DISTINCT " + reference.quotedColumn() + " FROM " + reference.quotedTable() + " WHERE "
                            + reference.quotedColumn() + " = ANY (:ids)"
                            + (reference.tenantOwned() ? " AND tenant_id = :tenantId" : ""))
                    .param("ids", ids.toArray(UUID[]::new));
            if (reference.tenantOwned()) {
                statement = statement.param("tenantId", scope.tenantId());
            }
            found.addAll(statement.query(UUID.class).list());
        }
        return found;
    }

    private static void requireIdentifier(String table) {
        if (table == null || !IDENTIFIER.matcher(table).matches()) {
            throw new IllegalArgumentException("Invalid table name");
        }
    }
}
