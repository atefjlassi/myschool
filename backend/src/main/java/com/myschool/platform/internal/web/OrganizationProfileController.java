package com.myschool.platform.internal.web;

import com.myschool.api.OrganizationProfileApi;
import com.myschool.api.model.OrganizationProfile;
import com.myschool.api.model.OrganizationProfileUpdateRequest;
import com.myschool.platform.internal.service.OrganizationProfileService;
import com.myschool.shared.web.PresentFieldsAdvice;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code /api/v1/organization} (F-101 step 1): the token's organization, owner-editable subset. */
@RestController
@RequiredArgsConstructor
class OrganizationProfileController implements OrganizationProfileApi {

    private final OrganizationProfileService organizationProfileService;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<OrganizationProfile> getOrganizationProfile() {
        return ResponseEntity.ok(SetupWebMapper.toProfile(organizationProfileService.get()));
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<OrganizationProfile> updateOrganizationProfile(OrganizationProfileUpdateRequest request) {
        return ResponseEntity.ok(SetupWebMapper.toProfile(
                organizationProfileService.update(SetupWebMapper.toPatch(request, PresentFieldsAdvice.present()))));
    }
}
