package com.myschool.identity.internal.web;

import com.myschool.api.model.CurrentUser;
import com.myschool.api.model.Locale;
import com.myschool.api.model.MembershipRole;
import com.myschool.api.model.OrganizationPlan;
import com.myschool.api.model.OrganizationStatus;
import com.myschool.api.model.OrganizationSummary;
import com.myschool.api.model.UserEstablishment;
import com.myschool.api.model.UserProfile;
import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.service.CurrentUserView;
import java.util.LinkedHashSet;

/** Internal model to generated OpenAPI DTOs (hand-written: a handful of fields, two enums). */
final class IdentityWebMapper {

    private IdentityWebMapper() {}

    static CurrentUser toDto(CurrentUserView view) {
        AppUser user = view.user();
        UserProfile profile = new UserProfile(
                        user.getId(),
                        user.getDisplayName(),
                        Locale.fromValue(user.getPreferredLocale()),
                        view.platformAdmin())
                .email(user.getEmail());
        CurrentUser dto = new CurrentUser()
                .accessStopped(view.accessStopped())
                .user(profile)
                .activeTenant(view.activeTenant() == null ? null : toDto(view.activeTenant()))
                .roles(new LinkedHashSet<>(view.roles().stream()
                        .map(role -> MembershipRole.fromValue(role.name()))
                        .toList()));
        view.organizations().forEach(organization -> dto.addOrganizationsItem(toDto(organization)));
        view.establishments()
                .forEach(item -> dto.addEstablishmentsItem(new UserEstablishment()
                        .id(item.establishment().id())
                        .nameFr(item.establishment().nameFr())
                        .nameAr(item.establishment().nameAr())
                        .roles(item.roles().stream()
                                .map(role -> MembershipRole.fromValue(role.name()))
                                .toList())));
        if (view.activeTenantPlan() != null) {
            dto.activeTenantPlan(new OrganizationPlan(
                    view.activeTenantPlan().maxStudents(),
                    view.activeTenantPlan().expiresOn()));
        }
        return dto;
    }

    static OrganizationSummary toDto(com.myschool.platform.OrganizationSummary organization) {
        return new OrganizationSummary(
                        organization.id(),
                        organization.legalNameFr(),
                        OrganizationStatus.fromValue(organization.status().name()))
                .legalNameAr(organization.legalNameAr());
    }
}
