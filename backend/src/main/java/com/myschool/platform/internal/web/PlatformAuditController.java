package com.myschool.platform.internal.web;

import com.myschool.api.PlatformAuditApi;
import com.myschool.api.model.AuditEventPage;
import com.myschool.platform.internal.service.PlatformAuditService;
import com.myschool.shared.audit.AuditFilter;
import java.time.OffsetDateTime;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code GET /api/v1/platform/audit-events} (F-004 AC-21): {@code PLATFORM_ADMIN} only. */
@RestController
@RequiredArgsConstructor
class PlatformAuditController implements PlatformAuditApi {

    private final PlatformAuditService platformAuditService;

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<AuditEventPage> listAuditEvents(
            UUID organizationId, String action, OffsetDateTime from, OffsetDateTime to, Integer page, Integer size) {
        AuditFilter filter = new AuditFilter(
                organizationId, action, from == null ? null : from.toInstant(), to == null ? null : to.toInstant());
        return ResponseEntity.ok(PlatformWebMapper.toPage(platformAuditService.list(filter, page, size)));
    }
}
