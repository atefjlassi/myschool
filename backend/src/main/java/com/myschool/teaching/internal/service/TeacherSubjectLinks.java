package com.myschool.teaching.internal.service;

import com.myschool.academic.LevelSubjectUse;
import com.myschool.academic.LevelSubjectWithdrawn;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.tenant.TenantContext;
import java.sql.Types;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Closes the subjects of teachers, always inside the caller's transaction (F-201 AC-11, AC-18, ADR-0031): with the class,
 * with the subject of the level, or because they are no longer ticked. Answers academic's question "how many teachers
 * have this subject today?".
 */
@Component
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class TeacherSubjectLinks implements LevelSubjectUse {

    /** %s: which open rows, on the alias {@code s}. */
    private static final String CLOSE = """
            UPDATE teacher_class_subject s
               SET to_date = GREATEST(s.from_date, :today), updated_at = now(), updated_by = :actor,
                   version = s.version + 1
              FROM teacher_class t
             WHERE t.tenant_id = :tenantId AND t.id = s.teacher_class_id
               AND s.tenant_id = :tenantId AND s.to_date IS NULL AND %s = ANY (:ids)
            RETURNING s.level_subject_id, s.school_class_id, t.user_id
            """;

    private static final String TEACHERS_TODAY = """
            SELECT s.level_subject_id, count(DISTINCT t.user_id) AS teachers
              FROM teacher_class_subject s
              JOIN teacher_class t ON t.tenant_id = s.tenant_id AND t.id = s.teacher_class_id
             WHERE s.tenant_id = :tenantId AND s.to_date IS NULL AND s.level_subject_id = ANY (:ids)
             GROUP BY s.level_subject_id
            """;

    private record Closed(UUID levelSubjectId, UUID schoolClassId, UUID userId) {}

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final SchoolDay schoolDay;

    @EventListener
    public void onWithdrawn(LevelSubjectWithdrawn event) {
        close("s.level_subject_id", List.of(event.levelSubjectId()));
    }

    void closeOfClasses(Collection<UUID> teacherClassIds) {
        close("s.teacher_class_id", teacherClassIds);
    }

    void closeRows(Collection<UUID> ids) {
        close("s.id", ids);
    }

    @Override
    public Map<UUID, Integer> teachersToday(Collection<UUID> levelSubjectIds) {
        Map<UUID, Integer> counts = new HashMap<>();
        jdbcClient
                .sql(TEACHERS_TODAY)
                .param("tenantId", tenantContext.requireTenant())
                .param("ids", levelSubjectIds.toArray(UUID[]::new))
                .query(row -> {
                    counts.put(row.getObject("level_subject_id", UUID.class), row.getInt("teachers"));
                });
        return counts;
    }

    private void close(String column, Collection<UUID> ids) {
        if (ids.isEmpty()) {
            return;
        }
        UUID tenantId = tenantContext.requireTenant();
        LocalDate today = schoolDay.today();
        jdbcClient
                .sql(CLOSE.formatted(column))
                .param("today", today)
                .param("actor", tenantContext.currentUserId().orElse(null), Types.OTHER)
                .param("tenantId", tenantId)
                .param("ids", ids.toArray(UUID[]::new))
                .query((rs, n) -> new Closed(
                        rs.getObject("level_subject_id", UUID.class),
                        rs.getObject("school_class_id", UUID.class),
                        rs.getObject("user_id", UUID.class)))
                .list()
                .forEach(closed -> auditLog.record(TeachingAuditActions.subject(
                        TeachingAuditActions.SUBJECT_REMOVED,
                        tenantId,
                        closed.levelSubjectId(),
                        closed.schoolClassId(),
                        closed.userId())));
    }
}
