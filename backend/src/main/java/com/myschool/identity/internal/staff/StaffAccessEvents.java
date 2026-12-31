package com.myschool.identity.internal.staff;

import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.staff.StaffAccessEvent.Action;
import com.myschool.shared.persistence.Ids;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Table {@code staff_access_event}: insert only, always in the transaction of the change (ADR-0028). JdbcClient and
 * no entity, like the audit log; every query names the tenant.
 */
@Repository
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class StaffAccessEvents {

    private static final String INSERT = """
            INSERT INTO staff_access_event (id, tenant_id, occurred_at, actor_user_id, action, role, establishment_id,
                                            previous_role, previous_establishment_id, user_id, invitation_id)
            VALUES (:id, :tenantId, :occurredAt, :actor, :action, :role, :establishmentId,
                    :previousRole, :previousEstablishmentId, :userId, :invitationId)
            """;

    /** Events of the person, and of the invitations this person accepted. */
    private static final String OF_PERSON = """
             FROM staff_access_event e
            WHERE e.tenant_id = :tenantId
              AND (e.user_id = :userId
                   OR e.invitation_id IN (SELECT accepted.invitation_id
                                            FROM staff_access_event accepted
                                           WHERE accepted.tenant_id = :tenantId
                                             AND accepted.user_id = :userId
                                             AND accepted.action = 'INVITATION_ACCEPTED'))
            """;

    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;
    private final Clock clock;

    public void record(StaffAccessEvent event) {
        jdbcClient
                .sql(INSERT)
                .param("id", Ids.uuidV7(clock))
                .param("tenantId", tenantContext.requireTenant())
                .param("occurredAt", Timestamp.from(event.occurredAt()))
                .param("actor", event.actorUserId())
                .param("action", event.action().name())
                .param("role", event.role().name())
                .param("establishmentId", event.establishmentId(), Types.OTHER)
                .param(
                        "previousRole",
                        event.previousRole() == null
                                ? null
                                : event.previousRole().name(),
                        Types.VARCHAR)
                .param("previousEstablishmentId", event.previousEstablishmentId(), Types.OTHER)
                .param("userId", event.userId(), Types.OTHER)
                .param("invitationId", event.invitationId(), Types.OTHER)
                .update();
    }

    /** What {@code actor} did with {@code invitation}; {@code acceptedBy} only for an acceptance. */
    public void record(Action action, Invitation invitation, UUID actor, @Nullable UUID acceptedBy, Instant now) {
        record(new StaffAccessEvent(
                now,
                actor,
                action,
                invitation.getRole(),
                invitation.getEstablishmentId(),
                null,
                null,
                acceptedBy,
                invitation.getId()));
    }

    /** Times of the invitation e-mails sent since {@code since} (first sends and repeats), oldest first. */
    public List<Instant> emailsSince(Instant since) {
        return jdbcClient
                .sql("SELECT occurred_at FROM staff_access_event WHERE tenant_id = :tenantId AND occurred_at > :since"
                        + " AND action IN ('INVITED', 'INVITATION_RESENT') ORDER BY occurred_at")
                .param("tenantId", tenantContext.requireTenant())
                .param("since", Timestamp.from(since))
                .query((rs, n) -> rs.getTimestamp("occurred_at").toInstant())
                .list();
    }

    /** Every stopped access of the organization, or of one person when {@code userId} is given. */
    List<StaffAccessEvent> stops(@Nullable UUID userId) {
        return jdbcClient
                .sql(
                        "SELECT e.* FROM staff_access_event e WHERE e.tenant_id = :tenantId AND e.action = 'ACCESS_STOPPED'"
                                + (userId == null ? "" : " AND e.user_id = :userId"))
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", userId, Types.OTHER)
                .query(StaffAccessEvents::map)
                .list();
    }

    /** History of a person, newest first. */
    List<StaffAccessEvent> ofPerson(UUID userId, int page, int size) {
        return jdbcClient
                .sql("SELECT e.*" + OF_PERSON + " ORDER BY e.occurred_at DESC, e.id DESC LIMIT :size OFFSET :offset")
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", userId)
                .param("size", size)
                .param("offset", (long) page * size)
                .query(StaffAccessEvents::map)
                .list();
    }

    long countOfPerson(UUID userId) {
        return jdbcClient
                .sql("SELECT count(*)" + OF_PERSON)
                .param("tenantId", tenantContext.requireTenant())
                .param("userId", userId)
                .query(Long.class)
                .single();
    }

    private static StaffAccessEvent map(ResultSet rs, int row) throws SQLException {
        String previousRole = rs.getString("previous_role");
        return new StaffAccessEvent(
                rs.getTimestamp("occurred_at").toInstant(),
                rs.getObject("actor_user_id", UUID.class),
                Action.valueOf(rs.getString("action")),
                Role.valueOf(rs.getString("role")),
                rs.getObject("establishment_id", UUID.class),
                previousRole == null ? null : Role.valueOf(previousRole),
                rs.getObject("previous_establishment_id", UUID.class),
                rs.getObject("user_id", UUID.class),
                rs.getObject("invitation_id", UUID.class));
    }
}
