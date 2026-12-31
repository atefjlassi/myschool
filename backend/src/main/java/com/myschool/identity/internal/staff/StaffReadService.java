package com.myschool.identity.internal.staff;

import static java.util.stream.Collectors.groupingBy;

import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.HistoryActor;
import com.myschool.api.model.MembershipRole;
import com.myschool.api.model.PageMetadata;
import com.myschool.api.model.Staff;
import com.myschool.api.model.StaffHistoryAction;
import com.myschool.api.model.StaffHistoryEvent;
import com.myschool.api.model.StaffHistoryPage;
import com.myschool.api.model.StaffMember;
import com.myschool.api.model.StaffStop;
import com.myschool.identity.StaffDirectory;
import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.identity.internal.staff.StaffQueries.Row;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.text.Collator;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * Staff list, one person, and their Historique (F-107 AC-1 to AC-6, AC-30, AC-31), as the caller may see them.
 *
 * <p>Everything is computed from what the caller sees: a person whose only active access is out of sight looks
 * stopped, or is absent. Nothing says that there is another access (AC-4).
 */
@Service
@RequiredArgsConstructor
public class StaffReadService {

    private final StaffQueries queries;
    private final StaffAccessEvents events;
    private final InvitationRepository invitationRepository;
    private final StaffDirectory staffDirectory;
    private final StaffViews views;
    private final EstablishmentAccess access;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final Clock clock;

    public Staff staff() {
        return transactions.readOnly(() -> {
            Viewer viewer = viewer(null);
            Collator french = Collator.getInstance(Locale.FRENCH);
            List<StaffMember> members = queries.rows(null).stream().collect(groupingBy(Row::userId)).values().stream()
                    .map(viewer::member)
                    .flatMap(Optional::stream)
                    .sorted(Comparator.comparing(StaffReadService::shownName, french)
                            .thenComparing(StaffMember::getUserId))
                    .toList();
            Instant now = Instant.now(clock);
            return new Staff(
                    viewer.places().size() > 1,
                    StaffAccessRules.mayGive(viewer.caller(), Role.SECRETARY, null),
                    members,
                    viewer.pending().stream()
                            .filter(invitation -> StaffAccessRules.isManaged(invitation.getRole())
                                    && StaffAccessRules.maySee(
                                            viewer.caller(), invitation.getRole(), invitation.getEstablishmentId()))
                            .map(invitation -> StaffViews.invitation(invitation, viewer.places(), viewer.caller(), now))
                            .toList());
        });
    }

    /** {@code 404 staff.memberNotFound} for an unknown person, one of another organization, or one out of sight. */
    public StaffMember member(UUID userId) {
        return transactions.readOnly(() -> visible(userId));
    }

    /** Owner only (the controller checks it). Refused acceptances are never in this table (AC-31). */
    public StaffHistoryPage history(UUID userId, int page, int size) {
        return transactions.readOnly(() -> {
            visible(userId);
            List<StaffAccessEvent> found = events.ofPerson(userId, page, size);
            long total = events.countOfPerson(userId);
            Map<UUID, com.myschool.identity.StaffMember> actors = staffDirectory.describe(
                    found.stream().map(StaffAccessEvent::actorUserId).collect(Collectors.toSet()));
            Map<UUID, EstablishmentRef> places = views.places();
            return new StaffHistoryPage(
                    found.stream().map(event -> event(event, actors, places)).toList(),
                    new PageMetadata(page, size, total, (int) Math.ceilDiv(total, size)));
        });
    }

    /** In the caller's transaction: the person after a change. */
    StaffMember visible(UUID userId) {
        return viewer(userId)
                .member(queries.rows(userId))
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STAFF_MEMBER_NOT_FOUND));
    }

    private Viewer viewer(@Nullable UUID userId) {
        Set<AccessGrant> caller = access.currentGrants();
        Map<UUID, List<StaffAccessEvent>> stops = events.stops(userId).stream()
                .filter(stop -> StaffAccessRules.maySee(caller, stop.role(), stop.establishmentId()))
                .collect(groupingBy(StaffAccessEvent::userId));
        Set<UUID> stoppers = stops.values().stream()
                .flatMap(Collection::stream)
                .map(StaffAccessEvent::actorUserId)
                .collect(Collectors.toSet());
        return new Viewer(
                tenantContext.currentUserId().orElseThrow(),
                caller,
                views.places(),
                stops,
                staffDirectory.describe(stoppers),
                invitationRepository.findAllPending());
    }

    /** What one caller sees; loaded once for the whole list. */
    private record Viewer(
            UUID callerId,
            Set<AccessGrant> caller,
            Map<UUID, EstablishmentRef> places,
            Map<UUID, List<StaffAccessEvent>> stops,
            Map<UUID, com.myschool.identity.StaffMember> stoppers,
            List<Invitation> pending) {

        /** Empty when the caller sees no access of this person, active or stopped. */
        Optional<StaffMember> member(List<Row> rows) {
            List<Row> visible = rows.stream()
                    .filter(row -> StaffAccessRules.maySee(
                            caller, row.grant().role(), row.grant().establishmentId()))
                    .toList();
            if (visible.isEmpty()) {
                return Optional.empty();
            }
            UUID userId = visible.getFirst().userId();
            List<Row> active = visible.stream().filter(Row::active).toList();
            StaffStop stop = active.isEmpty() ? lastStop(stops.getOrDefault(userId, List.of())) : null;
            if (active.isEmpty() && stop == null) {
                return Optional.empty();
            }
            boolean self = userId.equals(callerId);
            boolean owner = active.stream().anyMatch(row -> row.grant().role() == Role.OWNER);
            List<Row> stoppable = self || owner
                    ? List.of()
                    : active.stream().filter(this::manageable).toList();
            return Optional.of(new StaffMember()
                    .userId(userId)
                    .displayName(visible.getFirst().displayName())
                    .email(visible.getFirst().email())
                    .self(self)
                    .since(StaffViews.utc(visible.stream()
                            .map(Row::createdAt)
                            .min(Comparator.naturalOrder())
                            .orElseThrow()))
                    .accesses(active.stream()
                            .sorted(byRoleThenPlace())
                            .map(row -> StaffViews.access(row, places, !self && manageable(row)))
                            .toList())
                    .stopped(stop)
                    .pendingInvitations(cancelledByStop(userId, rows, stoppable))
                    .stoppable(!stoppable.isEmpty()));
        }

        private boolean manageable(Row row) {
            return StaffAccessRules.mayGive(
                    caller, row.grant().role(), row.grant().establishmentId());
        }

        /** AC-25: invitations of this person that nobody could answer for after the stop. */
        private int cancelledByStop(UUID userId, List<Row> rows, List<Row> stoppable) {
            if (stoppable.isEmpty()) {
                return 0;
            }
            Set<AccessGrant> left = rows.stream()
                    .filter(row -> row.active() && !stoppable.contains(row))
                    .map(Row::grant)
                    .collect(Collectors.toSet());
            return (int) pending.stream()
                    .filter(invitation ->
                            userId.equals(invitation.getSentBy()) && StaffGrants.unsendable(invitation, left))
                    .count();
        }

        private @Nullable StaffStop lastStop(List<StaffAccessEvent> events) {
            Instant last = events.stream()
                    .map(StaffAccessEvent::occurredAt)
                    .max(Comparator.naturalOrder())
                    .orElse(null);
            if (last == null) {
                return null;
            }
            List<StaffAccessEvent> together = events.stream()
                    .filter(event -> event.occurredAt().equals(last))
                    .toList();
            com.myschool.identity.StaffMember by =
                    stoppers.get(together.getFirst().actorUserId());
            return new StaffStop()
                    .stoppedAt(StaffViews.utc(last))
                    .stoppedBy(by == null ? null : by.displayName())
                    .accesses(together.stream()
                            .sorted(Comparator.comparing(StaffAccessEvent::role))
                            .map(event -> StaffViews.past(event.role(), event.establishmentId(), places))
                            .toList());
        }

        /** All schools first, then the schools in their order. */
        private Comparator<Row> byRoleThenPlace() {
            List<UUID> order = new ArrayList<>(places.keySet());
            return Comparator.<Row, Role>comparing(row -> row.grant().role())
                    .thenComparingInt(row -> order.indexOf(row.grant().establishmentId()));
        }
    }

    private static StaffHistoryEvent event(
            StaffAccessEvent event,
            Map<UUID, com.myschool.identity.StaffMember> actors,
            Map<UUID, EstablishmentRef> places) {
        return new StaffHistoryEvent()
                .occurredAt(StaffViews.utc(event.occurredAt()))
                .action(StaffHistoryAction.fromValue(event.action().name()))
                .actor(actor(event.actorUserId(), actors.get(event.actorUserId())))
                .access(StaffViews.past(event.role(), event.establishmentId(), places))
                .previous(
                        event.previousRole() == null
                                ? null
                                : StaffViews.past(event.previousRole(), event.previousEstablishmentId(), places));
    }

    private static HistoryActor actor(UUID userId, com.myschool.identity.@Nullable StaffMember member) {
        if (member == null) {
            return new HistoryActor().userId(userId).former(true).roles(List.of());
        }
        return new HistoryActor()
                .userId(userId)
                .displayName(member.displayName())
                .former(false)
                .roles(member.roles().stream()
                        .sorted()
                        .map(role -> MembershipRole.fromValue(role.name()))
                        .toList());
    }

    private static String shownName(StaffMember member) {
        String name = member.getDisplayName() == null ? member.getEmail() : member.getDisplayName();
        return name == null ? "" : name;
    }
}
