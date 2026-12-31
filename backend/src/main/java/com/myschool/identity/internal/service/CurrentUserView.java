package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.platform.OrganizationPlan;
import com.myschool.platform.OrganizationSummary;
import com.myschool.shared.security.Role;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** Internal result of {@code GET /me}, mapped to the generated {@code CurrentUser} DTO by the web layer. */
public record CurrentUserView(
        AppUser user,
        @Nullable OrganizationSummary activeTenant,
        List<Role> roles,
        List<OrganizationSummary> organizations,
        boolean platformAdmin,
        @Nullable OrganizationPlan activeTenantPlan,
        List<UserEstablishment> establishments,
        boolean accessStopped) {

    /** An establishment the user may work in, with their staff roles there (never empty). */
    public record UserEstablishment(EstablishmentSummary establishment, List<Role> roles) {

        public UserEstablishment {
            roles = List.copyOf(roles);
        }
    }
}
