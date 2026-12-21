package com.myschool.student.internal.service;

import com.myschool.api.model.HistoryActor;
import com.myschool.api.model.HistoryEvent;
import com.myschool.api.model.HistoryEventPage;
import com.myschool.api.model.HistoryOutcome;
import com.myschool.api.model.MembershipRole;
import com.myschool.identity.StaffDirectory;
import com.myschool.identity.StaffMember;
import com.myschool.shared.audit.AuditOutcome;
import com.myschool.shared.audit.AuditPage;
import com.myschool.shared.audit.AuditQuery;
import com.myschool.shared.audit.AuditRecord;
import com.myschool.shared.audit.AuditTarget;
import com.myschool.shared.persistence.Transactions;
import com.myschool.student.StudentAuditActions;
import com.myschool.student.internal.domain.Family;
import com.myschool.student.internal.domain.Student;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Historique of a student or a family (F-102 AC-33, design 7.3): OWNER (all), DIRECTOR (records in their
 * scope); others {@code 403} (role gate, or the record is visible with another role only); out of scope
 * {@code 404}. Outcomes {@code ok} and {@code denied}; a family's history includes its guardians' events
 * (context FAMILY), not its children's. Actors resolved by {@link StaffDirectory} at display time (current
 * roles); unknown = former staff. Reading the history writes nothing.
 */
@Service
@RequiredArgsConstructor
public class HistoryService {

    static final Set<AuditOutcome> OUTCOMES = Set.of(AuditOutcome.OK, AuditOutcome.DENIED);

    private final StudentAccess access;
    private final AuditQuery auditQuery;
    private final StaffDirectory staffDirectory;
    private final Transactions transactions;

    public HistoryEventPage forStudent(UUID studentId, int page, int size) {
        return transactions.readOnly(() -> {
            Student student = access.loadWritable(studentId, StudentRoles.MANAGE);
            return page(AuditTarget.of(StudentAuditActions.TARGET_STUDENT, student.getId()), page, size);
        });
    }

    public HistoryEventPage forFamily(UUID familyId, int page, int size) {
        return transactions.readOnly(() -> {
            Family family = access.loadWritableFamily(familyId, StudentRoles.MANAGE);
            return page(AuditTarget.withParts(StudentAuditActions.TARGET_FAMILY, family.getId()), page, size);
        });
    }

    private HistoryEventPage page(AuditTarget target, int page, int size) {
        AuditPage events = auditQuery.forTarget(target, OUTCOMES, page, size);
        Map<UUID, StaffMember> staff = staffDirectory.describe(events.content().stream()
                .map(AuditRecord::actorUserId)
                .filter(Objects::nonNull)
                .distinct()
                .toList());
        return new HistoryEventPage()
                .content(events.content().stream()
                        .map(event -> new HistoryEvent()
                                .occurredAt(StudentViews.offset(event.occurredAt()))
                                .action(event.action())
                                .outcome(
                                        HistoryOutcome.fromValue(event.outcome().code()))
                                .targetType(event.targetType())
                                .actor(actor(event.actorUserId(), staff)))
                        .toList())
                .page(StudentSearchService.metadata(page, size, events.totalElements()));
    }

    private static HistoryActor actor(UUID userId, Map<UUID, StaffMember> staff) {
        StaffMember member = userId == null ? null : staff.get(userId);
        if (member == null) {
            return new HistoryActor().userId(userId).former(true).roles(java.util.List.of());
        }
        return new HistoryActor()
                .userId(userId)
                .displayName(member.displayName())
                .former(false)
                .roles(member.roles().stream()
                        .map(role -> MembershipRole.fromValue(role.name()))
                        .sorted()
                        .toList());
    }
}
