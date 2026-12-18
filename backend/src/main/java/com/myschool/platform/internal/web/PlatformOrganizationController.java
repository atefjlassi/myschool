package com.myschool.platform.internal.web;

import com.myschool.api.PlatformOrganizationsApi;
import com.myschool.api.model.OrganizationCreateRequest;
import com.myschool.api.model.OrganizationDetail;
import com.myschool.api.model.OrganizationPage;
import com.myschool.api.model.OrganizationStatus;
import com.myschool.api.model.OrganizationStatusChangeRequest;
import com.myschool.api.model.OrganizationUpdateRequest;
import com.myschool.platform.internal.service.OrganizationAdminService;
import com.myschool.platform.internal.service.OrganizationView;
import com.myschool.shared.web.PresentFieldsAdvice;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code /api/v1/platform/organizations/**} (F-004 AC-1, AC-7, AC-10): {@code PLATFORM_ADMIN} only. */
@RestController
@RequiredArgsConstructor
class PlatformOrganizationController implements PlatformOrganizationsApi {

    private final OrganizationAdminService organizationAdminService;

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<OrganizationPage> listOrganizations(
            List<OrganizationStatus> status, String q, Integer page, Integer size, String sort) {
        List<com.myschool.platform.OrganizationStatus> statuses = status == null
                ? List.of()
                : status.stream()
                        .map(s -> com.myschool.platform.OrganizationStatus.valueOf(s.getValue()))
                        .toList();
        return ResponseEntity.ok(
                PlatformWebMapper.toPage(organizationAdminService.list(statuses, q, page, size, sort)));
    }

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<OrganizationDetail> createOrganization(OrganizationCreateRequest request) {
        OrganizationView created = organizationAdminService.create(PlatformWebMapper.toCommand(request));
        return ResponseEntity.created(URI.create(PATH_GET_ORGANIZATION.replace(
                        "{organizationId}", created.organization().getId().toString())))
                .body(PlatformWebMapper.toDetail(created));
    }

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<OrganizationDetail> getOrganization(UUID organizationId) {
        return ResponseEntity.ok(PlatformWebMapper.toDetail(organizationAdminService.get(organizationId)));
    }

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<OrganizationDetail> updateOrganization(
            UUID organizationId, OrganizationUpdateRequest request) {
        return ResponseEntity.ok(PlatformWebMapper.toDetail(organizationAdminService.update(
                organizationId, PlatformWebMapper.toPatch(request, PresentFieldsAdvice.present()))));
    }

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<OrganizationDetail> changeOrganizationStatus(
            UUID organizationId, OrganizationStatusChangeRequest request) {
        return ResponseEntity.ok(PlatformWebMapper.toDetail(organizationAdminService.changeStatus(
                organizationId,
                com.myschool.platform.OrganizationStatus.valueOf(
                        request.getStatus().getValue()),
                request.getVersion())));
    }
}
