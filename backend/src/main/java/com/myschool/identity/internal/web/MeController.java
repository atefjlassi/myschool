package com.myschool.identity.internal.web;

import com.myschool.api.IdentityApi;
import com.myschool.api.model.ActiveTenantRequest;
import com.myschool.api.model.CurrentUser;
import com.myschool.api.model.PreferredLocaleRequest;
import com.myschool.identity.internal.security.CurrentUserAuthentication;
import com.myschool.identity.internal.service.ActiveTenantService;
import com.myschool.identity.internal.service.CurrentUserService;
import com.myschool.identity.internal.service.PreferredLocaleService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.RestController;

/** {@code /api/v1/me/**}: tenant-optional, any authenticated user ({@code x-roles: [AUTHENTICATED]}). */
@RestController
@RequiredArgsConstructor
class MeController implements IdentityApi {

    private final CurrentUserService currentUserService;
    private final ActiveTenantService activeTenantService;
    private final PreferredLocaleService preferredLocaleService;

    @Override
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<CurrentUser> getCurrentUser() {
        return ResponseEntity.ok(IdentityWebMapper.toDto(currentUserService.currentUser(principal())));
    }

    @Override
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Void> setActiveTenant(ActiveTenantRequest activeTenantRequest) {
        activeTenantService.setActiveTenant(principal(), activeTenantRequest.getOrganizationId());
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Void> setPreferredLocale(PreferredLocaleRequest preferredLocaleRequest) {
        preferredLocaleService.setPreferredLocale(
                principal().userId(), preferredLocaleRequest.getLocale().getValue());
        return ResponseEntity.noContent().build();
    }

    private static com.myschool.identity.internal.security.CurrentUser principal() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication instanceof CurrentUserAuthentication current) {
            return current.getPrincipal();
        }
        throw new AuthenticationCredentialsNotFoundException("No resolved current user");
    }
}
