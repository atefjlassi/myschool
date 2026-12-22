package com.myschool.student.internal.domain;

import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.sql.Types;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Matricule numbering of the current organization (F-102 design 5, AC-25..AC-27).
 *
 * <p>Two-step use inside the creating transaction: {@link #reserveNext()} (automatic) or {@link
 * #reserveManual} (typed by OWNER/DIRECTOR, imported by F-109) inserts the key into {@code used_matricule}
 * with no student yet; once the student is persisted, {@link #bind} records its id. A rollback undoes both
 * (and {@code next_number}).
 *
 * <ul>
 *   <li><b>Automatic</b>: locks the organization's {@code student_numbering} row ({@code FOR UPDATE},
 *       created lazily), probes {@code format(n), format(n+1), …} 500 at a time against {@code
 *       used_matricule}, takes the first free value (manual values are skipped), sets {@code next_number}
 *       past it. Concurrent registrations of one organization wait on that row (milliseconds); other
 *       organizations are not affected. Lock order: numbering row first, then any family row.
 *   <li><b>Manual</b>: no numbering lock; the {@code used_matricule} primary key decides ({@code
 *       ON CONFLICT DO NOTHING}). A key already held by <em>this</em> student (changed back) is accepted.
 *   <li>Never reissued: {@code used_matricule} rows are never deleted (the app role has no DELETE).
 * </ul>
 *
 * Matricules identify minors: never logged, never in audit rows.
 */
@Component
@RequiredArgsConstructor
public class MatriculeSequencer {

    /** AC-26 format of any matricule (typed, imported or generated). */
    public static final Pattern FORMAT = Pattern.compile("^[A-Za-z0-9/-]{1,20}$");

    /** AC-27 prefix format. */
    public static final Pattern PREFIX_FORMAT = Pattern.compile("^[A-Z0-9-]{0,6}$");

    public static final int MIN_WIDTH = 4;
    public static final int MAX_WIDTH = 8;
    static final int PROBE_BATCH = 500;
    static final int MAX_LENGTH = 20;

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    /** Current settings (or defaults), without locking. */
    public record Settings(String prefix, int width, long nextNumber) {

        /** {@code prefix + n}, zero-padded to {@code width} digits (a minimum: never truncated). */
        public String format(long number) {
            String digits = Long.toString(number);
            String padded = digits.length() >= width ? digits : "0".repeat(width - digits.length()) + digits;
            return prefix + padded;
        }
    }

    /** True for a valid matricule (AC-26). */
    public static boolean isValidFormat(@Nullable String matricule) {
        return matricule != null && FORMAT.matcher(matricule).matches();
    }

    /** Registry key of a matricule: upper case (uniqueness is case-insensitive). */
    public static String key(String matricule) {
        return matricule.toUpperCase(Locale.ROOT);
    }

    /** The organization's settings, defaults when the row does not exist yet. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Settings settings() {
        UUID tenantId = tenantContext.requireTenant();
        return jdbcClient
                .sql("SELECT prefix, width, next_number FROM student_numbering WHERE tenant_id = :tenantId")
                .param("tenantId", tenantId)
                .query((rs, n) -> new Settings(rs.getString("prefix"), rs.getInt("width"), rs.getLong("next_number")))
                .optional()
                .orElseGet(() -> new Settings(StudentNumbering.DEFAULT_PREFIX, StudentNumbering.DEFAULT_WIDTH, 1));
    }

    /** Creates the organization's settings row with the defaults if missing (idempotent, no lock kept). */
    @Transactional(propagation = Propagation.MANDATORY)
    public void ensureSettingsRow() {
        jdbcClient
                .sql("INSERT INTO student_numbering (tenant_id, created_by, updated_by)"
                        + " VALUES (:tenantId, :userId, :userId) ON CONFLICT (tenant_id) DO NOTHING")
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", tenantContext.currentUserId().orElse(null))
                .update();
    }

    /**
     * Next free matricule, reserved (no student yet): call {@link #bind} once the student is persisted.
     * Holds the numbering row lock until the end of the caller's transaction.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public String reserveNext() {
        UUID tenantId = tenantContext.requireTenant();
        ensureSettingsRow();
        Settings settings = jdbcClient
                .sql("SELECT prefix, width, next_number FROM student_numbering WHERE tenant_id = :tenantId FOR UPDATE")
                .param("tenantId", tenantId)
                .query((rs, n) -> new Settings(rs.getString("prefix"), rs.getInt("width"), rs.getLong("next_number")))
                .single();
        // the probe saw the value free and automatic numbering is serialized: only a concurrent manual entry
        // (no numbering lock) can take it between probe and insert. Probe again once, then give up with 409.
        long number = firstFree(tenantId, settings);
        String matricule = settings.format(number);
        if (insertKey(tenantId, key(matricule)) != 1) {
            number = firstFree(tenantId, settings);
            matricule = settings.format(number);
            if (insertKey(tenantId, key(matricule)) != 1) {
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
        }
        jdbcClient
                .sql("UPDATE student_numbering SET next_number = :next WHERE tenant_id = :tenantId")
                .param("next", number + 1)
                .param("tenantId", tenantId)
                .update();
        return matricule;
    }

    /** {@code count} free matricules in order, reserved together (F-109): same rules as {@link #reserveNext()}. */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<String> reserveBlock(int count) {
        UUID tenantId = tenantContext.requireTenant();
        ensureSettingsRow();
        Settings settings = jdbcClient
                .sql("SELECT prefix, width, next_number FROM student_numbering WHERE tenant_id = :tenantId FOR UPDATE")
                .param("tenantId", tenantId)
                .query((rs, n) -> new Settings(rs.getString("prefix"), rs.getInt("width"), rs.getLong("next_number")))
                .single();
        List<String> reserved = new ArrayList<>(count);
        long number = settings.nextNumber();
        while (reserved.size() < count) {
            Map<String, String> candidates = new LinkedHashMap<>();
            for (; candidates.size() < count - reserved.size(); number++) {
                String matricule = settings.format(number);
                if (matricule.length() > MAX_LENGTH) {
                    throw new IllegalStateException("Matricule sequence exhausted");
                }
                candidates.put(key(matricule), matricule);
            }
            // one statement; the numbers already taken by hand are skipped
            Set<String> free = new HashSet<>(jdbcClient
                    .sql("INSERT INTO used_matricule (tenant_id, matricule_key, created_by)"
                            + " SELECT :tenantId, k, :userId FROM unnest(CAST(:keys AS varchar[])) AS k"
                            + " ON CONFLICT (tenant_id, matricule_key) DO NOTHING RETURNING matricule_key")
                    .param("tenantId", tenantId)
                    .param("userId", tenantContext.currentUserId().orElse(null), Types.OTHER)
                    .param("keys", candidates.keySet().toArray(String[]::new))
                    .query(String.class)
                    .list());
            candidates.forEach((key, matricule) -> {
                if (free.contains(key)) {
                    reserved.add(matricule);
                }
            });
        }
        jdbcClient
                .sql("UPDATE student_numbering SET next_number = :next WHERE tenant_id = :tenantId")
                .param("next", number)
                .param("tenantId", tenantId)
                .update();
        return reserved;
    }

    /**
     * Reserves a typed matricule (format already checked, {@link #isValidFormat}). True when reserved now, or
     * already held by {@code studentId} (a changed-back matricule); false when another student holds or held
     * it ({@code 409 student.matriculeInUse}). {@code next_number} is unchanged.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean reserveManual(String matricule, @Nullable UUID studentId) {
        if (!isValidFormat(matricule)) {
            throw new IllegalArgumentException("Invalid matricule format");
        }
        UUID tenantId = tenantContext.requireTenant();
        String key = key(matricule);
        if (insertKey(tenantId, key, studentId) == 1) {
            return true;
        }
        Optional<UUID> holder = jdbcClient
                .sql("SELECT student_id FROM used_matricule WHERE tenant_id = :tenantId AND matricule_key = :key")
                .param("tenantId", tenantId)
                .param("key", key)
                .query((rs, n) -> Optional.ofNullable(rs.getObject("student_id", UUID.class)))
                .single();
        return studentId != null && holder.isPresent() && holder.get().equals(studentId);
    }

    /** Records the student holding a matricule reserved without one ({@link #reserveNext}/{@link #reserveManual}). */
    @Transactional(propagation = Propagation.MANDATORY)
    public void bind(String matricule, UUID studentId) {
        int updated = jdbcClient
                .sql("UPDATE used_matricule SET student_id = :studentId"
                        + " WHERE tenant_id = :tenantId AND matricule_key = :key"
                        + " AND (student_id IS NULL OR student_id = :studentId)")
                .param("studentId", studentId)
                .param("tenantId", tenantContext.requireTenant())
                .param("key", key(matricule))
                .update();
        if (updated != 1) {
            throw new IllegalStateException("Matricule not reserved for this student");
        }
    }

    /** {@link #bind} for a block: matricules by the student that now holds each. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void bindAll(Map<UUID, String> matriculeByStudent) {
        List<UUID> students = List.copyOf(matriculeByStudent.keySet());
        int updated = jdbcClient
                .sql(
                        "UPDATE used_matricule u SET student_id = b.student_id"
                                + " FROM unnest(CAST(:keys AS varchar[]), CAST(:students AS uuid[])) AS b(matricule_key, student_id)"
                                + " WHERE u.tenant_id = :tenantId AND u.matricule_key = b.matricule_key AND u.student_id IS NULL")
                .param(
                        "keys",
                        students.stream()
                                .map(id -> key(matriculeByStudent.get(id)))
                                .toArray(String[]::new))
                .param("students", students.toArray(UUID[]::new))
                .param("tenantId", tenantContext.requireTenant())
                .update();
        if (updated != students.size()) {
            throw new IllegalStateException("Matricule not reserved for this student");
        }
    }

    /** AC-27 preview: the value {@link #reserveNext} would give now (no lock; may be overtaken). */
    @Transactional(propagation = Propagation.MANDATORY)
    public String preview(Settings settings) {
        return settings.format(firstFree(tenantContext.requireTenant(), settings));
    }

    /** First free number from {@code next_number} (package-private for the race test). */
    long firstFree(UUID tenantId, Settings settings) {
        long start = settings.nextNumber();
        while (true) {
            List<String> candidates = new ArrayList<>(PROBE_BATCH);
            for (long n = start; n < start + PROBE_BATCH; n++) {
                String candidate = settings.format(n);
                if (candidate.length() > MAX_LENGTH) {
                    throw new IllegalStateException("Matricule sequence exhausted");
                }
                candidates.add(key(candidate));
            }
            Set<String> used = new HashSet<>(jdbcClient
                    .sql("SELECT matricule_key FROM used_matricule"
                            + " WHERE tenant_id = :tenantId AND matricule_key IN (:keys)")
                    .param("tenantId", tenantId)
                    .param("keys", candidates)
                    .query(String.class)
                    .list());
            for (int i = 0; i < candidates.size(); i++) {
                if (!used.contains(candidates.get(i))) {
                    return start + i;
                }
            }
            start += PROBE_BATCH;
        }
    }

    private int insertKey(UUID tenantId, String key) {
        return insertKey(tenantId, key, null);
    }

    private int insertKey(UUID tenantId, String key, @Nullable UUID studentId) {
        return jdbcClient
                .sql("INSERT INTO used_matricule (tenant_id, matricule_key, student_id, created_by)"
                        + " VALUES (:tenantId, :key, :studentId, :userId)"
                        + " ON CONFLICT (tenant_id, matricule_key) DO NOTHING")
                .param("tenantId", tenantId)
                .param("key", key)
                .param("studentId", studentId)
                .param("userId", tenantContext.currentUserId().orElse(null))
                .update();
    }
}
