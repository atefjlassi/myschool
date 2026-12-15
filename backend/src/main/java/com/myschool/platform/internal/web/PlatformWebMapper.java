package com.myschool.platform.internal.web;

import com.myschool.api.model.AuditActorType;
import com.myschool.api.model.AuditEvent;
import com.myschool.api.model.AuditEventPage;
import com.myschool.api.model.AuditOutcome;
import com.myschool.api.model.OrganizationCreateRequest;
import com.myschool.api.model.OrganizationDetail;
import com.myschool.api.model.OrganizationListItem;
import com.myschool.api.model.OrganizationPage;
import com.myschool.api.model.OrganizationStatus;
import com.myschool.api.model.OrganizationUpdateRequest;
import com.myschool.api.model.PageMetadata;
import com.myschool.platform.internal.domain.Organization;
import com.myschool.platform.internal.service.OrganizationCreateCommand;
import com.myschool.platform.internal.service.OrganizationListView;
import com.myschool.platform.internal.service.OrganizationPatch;
import com.myschool.platform.internal.service.OrganizationView;
import com.myschool.platform.internal.service.PlatformAuditService;
import com.myschool.shared.audit.AuditRecord;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashSet;
import java.util.Set;

/** Generated OpenAPI DTOs to/from platform internal types (hand-written: mostly 1:1 fields). */
final class PlatformWebMapper {

    private PlatformWebMapper() {}

    static OrganizationCreateCommand toCommand(OrganizationCreateRequest request) {
        return OrganizationCreateCommand.builder()
                .legalNameFr(request.getLegalNameFr())
                .legalNameAr(request.getLegalNameAr())
                .taxId(request.getTaxId())
                .phone(request.getPhone())
                .email(request.getEmail())
                .addressFr(request.getAddressFr())
                .addressAr(request.getAddressAr())
                .planMaxStudents(request.getPlanMaxStudents())
                .planExpiresOn(request.getPlanExpiresOn())
                .build();
    }

    static OrganizationPatch toPatch(OrganizationUpdateRequest request, Set<String> present) {
        return OrganizationPatch.builder()
                .version(request.getVersion())
                .present(Set.copyOf(present))
                .slug(request.getSlug())
                .legalNameFr(request.getLegalNameFr())
                .legalNameAr(request.getLegalNameAr())
                .taxId(request.getTaxId())
                .phone(request.getPhone())
                .email(request.getEmail())
                .addressFr(request.getAddressFr())
                .addressAr(request.getAddressAr())
                .planMaxStudents(request.getPlanMaxStudents())
                .planExpiresOn(request.getPlanExpiresOn())
                .build();
    }

    static OrganizationDetail toDetail(OrganizationView view) {
        Organization o = view.organization();
        Set<OrganizationStatus> allowed = new LinkedHashSet<>();
        o.getStatus().allowedTransitions().forEach(s -> allowed.add(OrganizationStatus.fromValue(s.name())));
        return new OrganizationDetail()
                .id(o.getId())
                .slug(o.getSlug())
                .legalNameFr(o.getLegalNameFr())
                .legalNameAr(o.getLegalNameAr())
                .taxId(o.getTaxId())
                .phone(o.getPhone())
                .email(o.getEmail())
                .addressFr(o.getAddressFr())
                .addressAr(o.getAddressAr())
                .status(OrganizationStatus.fromValue(o.getStatus().name()))
                .allowedTransitions(allowed)
                .planMaxStudents(o.getPlanMaxStudents())
                .planExpiresOn(o.getPlanExpiresOn())
                .activeStudents(view.activeStudents())
                .statusChangedAt(utc(o.getStatusChangedAt()))
                .createdAt(utc(o.getCreatedAt()))
                .updatedAt(utc(o.getUpdatedAt()))
                .version(o.getVersion());
    }

    static OrganizationPage toPage(OrganizationListView list) {
        OrganizationPage page = new OrganizationPage()
                .page(new PageMetadata(list.page(), list.size(), list.totalElements(), list.totalPages()));
        list.content().forEach(view -> {
            Organization o = view.organization();
            page.addContentItem(new OrganizationListItem()
                    .id(o.getId())
                    .slug(o.getSlug())
                    .legalNameFr(o.getLegalNameFr())
                    .legalNameAr(o.getLegalNameAr())
                    .status(OrganizationStatus.fromValue(o.getStatus().name()))
                    .planMaxStudents(o.getPlanMaxStudents())
                    .planExpiresOn(o.getPlanExpiresOn())
                    .activeStudents(view.activeStudents())
                    .createdAt(utc(o.getCreatedAt())));
        });
        return page;
    }

    static AuditEventPage toPage(PlatformAuditService.AuditEventsView view) {
        AuditEventPage page = new AuditEventPage()
                .page(new PageMetadata(
                        view.page().page(),
                        view.page().size(),
                        view.page().totalElements(),
                        view.page().totalPages()));
        for (AuditRecord r : view.page().content()) {
            page.addContentItem(new AuditEvent()
                    .id(r.id())
                    .occurredAt(utc(r.occurredAt()))
                    .actorType(AuditActorType.fromValue(r.actorType().name()))
                    .actorUserId(r.actorUserId())
                    .platformScope(r.platformScope())
                    .organizationId(r.tenantId())
                    .organizationName(
                            r.tenantId() == null
                                    ? null
                                    : view.organizationNames().get(r.tenantId()))
                    .action(r.action())
                    .targetType(r.targetType())
                    .targetId(r.targetId())
                    .outcome(AuditOutcome.fromValue(r.outcome().code()))
                    .reason(r.reason())
                    .errorCode(r.errorCode())
                    .requestId(r.requestId()));
        }
        return page;
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }
}
