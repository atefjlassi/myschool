package com.myschool.identity.internal.staff;

import com.myschool.api.model.StaffMember;
import com.myschool.identity.MembershipChanged;
import com.myschool.identity.internal.domain.AccountBindingViolation;
import com.myschool.identity.internal.domain.AccountBindings;
import com.myschool.identity.internal.domain.Membership;
import com.myschool.identity.internal.staff.StaffAccessEvent.Action;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Adds, changes, removes and stops the accesses of a person (F-107 AC-20 to AC-28). One transaction: the person is
 * locked, the rights are checked on the old and the new access, the change and both of its traces are written. After
 * the commit {@link MembershipChanged} empties the cached rights, so the next request of the person is refused (AC-23).
 */
@Service
@RequiredArgsConstructor
public class StaffAccessService {

    static final String ACCESS_ADDED = "staff.accessAdded";
    static final String ACCESS_CHANGED = "staff.accessChanged";

    private final StaffGrants grants;
    private final StaffReadService readService;
    private final StaffAccessEvents events;
    private final AccountBindings accountBindings;
    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess access;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;
    private final ApplicationEventPublisher publisher;
    private final Clock clock;

    /** One write on a person: who does it, when, and the memberships read after the lock. */
    private record Change(UUID userId, List<Membership> rows, UUID actor, Instant now, AuditEntry audit) {

        List<Membership> active() {
            return rows.stream().filter(StaffGrants::isActive).toList();
        }
    }

    /** AC-20, AC-21, AC-27: also gives an access back to a person whose access is stopped. */
    public StaffMember add(UUID userId, Role role, @Nullable UUID establishmentId) {
        return write(ACCESS_ADDED, userId, null, change -> {
            requireNotOwner(change);
            requireMayGive(role, establishmentId);
            requirePlace(establishmentId);
            if (!accountBindings.allows(userId, tenantContext.requireTenant(), role)) {
                throw accountUnavailable();
            }
            Membership given = give(change, change.rows(), role, establishmentId);
            auditLog.record(change.audit().withTargetId(given.getId()));
            events.record(new StaffAccessEvent(
                    change.now(),
                    change.actor(),
                    Action.ACCESS_ADDED,
                    role,
                    establishmentId,
                    null,
                    null,
                    userId,
                    null));
        });
    }

    /** AC-20: the old access is stopped and the new one given, so the id of the access changes. */
    public StaffMember change(UUID userId, UUID accessId, long version, Role role, @Nullable UUID establishmentId) {
        return write(ACCESS_CHANGED, userId, accessId, change -> {
            Membership old = requireAccess(change, accessId, version);
            requireMayGive(role, establishmentId);
            requirePlace(establishmentId);
            AccessGrant wanted = new AccessGrant(role, establishmentId);
            AccessGrant before = StaffGrants.grant(old);
            if (wanted.equals(before)) {
                throw ApiProblemException.conflict(ProblemCodes.STAFF_ACCESS_EXISTS);
            }
            grants.stop(old);
            give(change, change.rows(), role, establishmentId);
            auditLog.record(change.audit());
            events.record(new StaffAccessEvent(
                    change.now(),
                    change.actor(),
                    Action.ACCESS_CHANGED,
                    role,
                    establishmentId,
                    before.role(),
                    before.establishmentId(),
                    userId,
                    null));
        });
    }

    /** AC-20: one access. Removing the last one is a stop. */
    public StaffMember remove(UUID userId, UUID accessId, long version) {
        return write(
                StaffGrants.ACCESS_STOPPED,
                userId,
                accessId,
                change -> stop(change, requireAccess(change, accessId, version)));
    }

    /** AC-22: every access the caller may manage. */
    public StaffMember stop(UUID userId) {
        return write(StaffGrants.ACCESS_STOPPED, userId, null, change -> {
            requireNotOwner(change);
            List<Membership> seen =
                    change.active().stream().filter(this::visible).toList();
            if (seen.isEmpty()) {
                throw ApiProblemException.conflict(ProblemCodes.STAFF_ACCESS_STOPPED);
            }
            List<Membership> mine = seen.stream()
                    .filter(row ->
                            StaffAccessRules.mayGive(access.currentGrants(), row.getRole(), row.getEstablishmentId()))
                    .toList();
            if (mine.isEmpty()) {
                throw notAllowed();
            }
            mine.forEach(row -> stop(change, row));
        });
    }

    private void stop(Change change, Membership row) {
        grants.stop(row);
        auditLog.record(grants.stopped(row, null));
        events.record(new StaffAccessEvent(
                change.now(),
                change.actor(),
                Action.ACCESS_STOPPED,
                row.getRole(),
                row.getEstablishmentId(),
                null,
                null,
                change.userId(),
                null));
    }

    private StaffMember write(String action, UUID userId, @Nullable UUID accessId, Consumer<Change> work) {
        UUID tenantId = tenantContext.requireTenant();
        UUID actor = tenantContext.currentUserId().orElseThrow();
        AuditEntry audit = AuditEntry.builder(action)
                .tenantId(tenantId)
                .target(StaffGrants.TARGET_MEMBERSHIP, accessId)
                .context(StaffGrants.CONTEXT_USER, userId)
                .build();
        return auditLog.guard(
                audit,
                () -> transactions.inTransaction(() -> {
                    if (userId.equals(actor)) {
                        throw ApiProblemException.conflict(ProblemCodes.STAFF_OWN_ACCESS);
                    }
                    List<Membership> rows = grants.lock(userId);
                    readService.visible(userId);
                    Change change = new Change(userId, rows, actor, Instant.now(clock), audit);
                    work.accept(change);
                    Set<AccessGrant> left = StaffGrants.activeGrants(grants.lock(userId));
                    grants.cancelUnsendable(userId, left, actor, change.now());
                    publisher.publishEvent(new MembershipChanged(tenantId, userId));
                    return readService.visible(userId);
                }));
    }

    /** {@code 409 staff.accessExists} when the person already has it, here or through all the schools. */
    private Membership give(Change change, List<Membership> rows, Role role, @Nullable UUID establishmentId) {
        Membership given;
        try {
            given = grants.give(rows, change.userId(), role, establishmentId);
        } catch (DataIntegrityViolationException e) {
            // the database guard refused after the pre-check passed (F-006 race)
            throw AccountBindingViolation.matches(e) ? accountUnavailable() : e;
        }
        if (given == null) {
            throw ApiProblemException.conflict(ProblemCodes.STAFF_ACCESS_EXISTS);
        }
        return given;
    }

    /** The access, still active and unchanged since the caller read it, that the caller may manage. */
    private Membership requireAccess(Change change, UUID accessId, long version) {
        Membership row = change.rows().stream()
                .filter(found -> found.getId().equals(accessId) && visible(found))
                .findFirst()
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STAFF_MEMBER_NOT_FOUND));
        if (!StaffGrants.isActive(row) || row.getVersion() != version) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        requireMayGive(row.getRole(), row.getEstablishmentId());
        return row;
    }

    private boolean visible(Membership row) {
        return StaffAccessRules.maySee(access.currentGrants(), row.getRole(), row.getEstablishmentId());
    }

    /** An owner is managed by MySchool. A director does not see owners, so nothing tells them here. */
    private void requireNotOwner(Change change) {
        if (change.active().stream().anyMatch(row -> row.getRole() == Role.OWNER && visible(row))) {
            throw notAllowed();
        }
    }

    private void requireMayGive(Role role, @Nullable UUID establishmentId) {
        if (!StaffAccessRules.mayGive(access.currentGrants(), role, establishmentId)) {
            throw notAllowed();
        }
    }

    private void requirePlace(@Nullable UUID establishmentId) {
        if (establishmentId != null && !establishmentApi.exists(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
    }

    private static ApiProblemException notAllowed() {
        return new ApiProblemException(
                HttpStatus.FORBIDDEN, ProblemCodes.STAFF_ACCESS_NOT_ALLOWED, "Access the caller may not manage");
    }

    private static ApiProblemException accountUnavailable() {
        return ApiProblemException.conflict(ProblemCodes.STAFF_ACCOUNT_UNAVAILABLE);
    }
}
