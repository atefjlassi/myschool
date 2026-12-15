package com.myschool.platform.internal.service;

import com.myschool.platform.internal.domain.Organization;
import com.myschool.platform.internal.domain.OrganizationRepository;
import com.myschool.shared.audit.AuditFilter;
import com.myschool.shared.audit.AuditPage;
import com.myschool.shared.audit.AuditQuery;
import com.myschool.shared.audit.AuditRecord;
import com.myschool.shared.tenant.TenantContext;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Platform audit page (F-004 AC-21): reads {@code audit_event} under {@code runAsPlatform} (the only
 * scope RLS lets read it) and adds the current FR legal name of each organization (one {@code IN}
 * query per page). Actor names are not resolved: ids only.
 */
@Service
@RequiredArgsConstructor
public class PlatformAuditService {

    static final String REASON = "platform console: list audit events";

    private final TenantContext tenantContext;
    private final AuditQuery auditQuery;
    private final OrganizationRepository organizationRepository;

    public record AuditEventsView(AuditPage page, Map<UUID, String> organizationNames) {}

    public AuditEventsView list(AuditFilter filter, int page, int size) {
        return tenantContext.runAsPlatform(REASON, () -> {
            AuditPage result = auditQuery.page(filter, page, size);
            Set<UUID> organizationIds = result.content().stream()
                    .map(AuditRecord::tenantId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            Map<UUID, String> names = organizationIds.isEmpty()
                    ? Map.of()
                    : organizationRepository.findAllById(organizationIds).stream()
                            .collect(Collectors.toMap(Organization::getId, Organization::getLegalNameFr));
            return new AuditEventsView(result, names);
        });
    }
}
