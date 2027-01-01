package com.myschool.teaching.internal.service;

import com.myschool.academic.SchoolClassDeactivated;
import com.myschool.identity.StaffAccessEnded;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import java.sql.Types;
import java.time.LocalDate;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Closes links, always inside the caller's transaction (ADR-0029 §6): the listeners take part in the stop of an access
 * and in the deactivation of a class, and their failure cancels them (F-111 AC-17, AC-18).
 *
 * <p>One SQL statement, not entities: a link that another transaction closes at the same moment is simply not found.
 */
@Component
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class TeacherClassLinks {

    /** Exactly one of the two filters is given with a null, which means "any". */
    private static final String CLOSE = """
            UPDATE teacher_class
               SET to_date = GREATEST(from_date, :today), updated_at = now(), updated_by = :actor, version = version + 1
             WHERE tenant_id = :tenantId AND to_date IS NULL
               AND (:userId::uuid IS NULL OR user_id = :userId::uuid)
               AND (:establishmentId::uuid IS NULL OR establishment_id = :establishmentId::uuid)
               AND (:schoolClassId::uuid IS NULL OR school_class_id = :schoolClassId::uuid)
            RETURNING id, user_id, school_class_id
            """;

    private record Closed(UUID id, UUID userId, UUID schoolClassId) {}

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final TeacherSubjectLinks subjectLinks;
    private final SchoolDay schoolDay;

    @EventListener
    public void onAccessEnded(StaffAccessEnded event) {
        if (event.role() == Role.TEACHER && event.establishmentId() != null) {
            close(event.userId(), event.establishmentId(), null);
        }
    }

    @EventListener
    public void onClassDeactivated(SchoolClassDeactivated event) {
        close(null, null, event.schoolClassId());
    }

    /** False when the teacher does not have the class. */
    boolean closeOne(UUID userId, UUID establishmentId, UUID schoolClassId) {
        return close(userId, establishmentId, schoolClassId) > 0;
    }

    LocalDate today() {
        return schoolDay.today();
    }

    private int close(@Nullable UUID userId, @Nullable UUID establishmentId, @Nullable UUID schoolClassId) {
        if (userId == null && schoolClassId == null) {
            throw new IllegalArgumentException("a teacher or a class is required");
        }
        UUID tenantId = tenantContext.requireTenant();
        var closed = jdbcClient
                .sql(CLOSE)
                .param("today", today())
                .param("actor", tenantContext.currentUserId().orElse(null), Types.OTHER)
                .param("tenantId", tenantId)
                .param("userId", userId, Types.OTHER)
                .param("establishmentId", establishmentId, Types.OTHER)
                .param("schoolClassId", schoolClassId, Types.OTHER)
                .query((rs, n) -> new Closed(
                        rs.getObject("id", UUID.class),
                        rs.getObject("user_id", UUID.class),
                        rs.getObject("school_class_id", UUID.class)))
                .list();
        closed.forEach(link -> auditLog.record(TeachingAuditActions.entry(
                TeachingAuditActions.REMOVED, tenantId, link.schoolClassId(), link.userId())));
        // F-201 AC-18: what they gave there ends with the class
        subjectLinks.closeOfClasses(closed.stream().map(Closed::id).toList());
        return closed.size();
    }
}
