package com.myschool.platform.internal.service;

import static com.myschool.platform.internal.service.PlatformAuditActions.ORGANIZATION_UPDATED;
import static com.myschool.platform.internal.service.PlatformAuditActions.TARGET_ORGANIZATION;

import com.myschool.platform.internal.domain.Organization;
import com.myschool.platform.internal.domain.OrganizationRepository;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * The owner's view of their organization (F-101 step 1, design 6.1). The organization is always the
 * current tenant ({@link TenantContext#requireTenant()}), never an id from the request
 * (OrganizationProfileArchTest). Only the legal/contact subset is writable; slug, plan, status and
 * {@code legalNameFr} stay platform-only. Same {@code version} as the console.
 */
@Service
@RequiredArgsConstructor
public class OrganizationProfileService {

    private final OrganizationRepository organizationRepository;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final Transactions transactions;

    public Organization get() {
        UUID organizationId = tenantContext.requireTenant();
        return transactions.readOnly(() -> find(organizationId));
    }

    /** Merge-patch; audited {@code organization.updated} (platform_scope false), failures too. */
    public Organization update(OrganizationProfilePatch patch) {
        UUID organizationId = tenantContext.requireTenant();
        AuditEntry template = AuditEntry.builder(ORGANIZATION_UPDATED)
                .tenantId(organizationId)
                .target(TARGET_ORGANIZATION, organizationId)
                .build();
        return auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    Organization organization = find(organizationId);
                    if (patch.getVersion() == null || !Objects.equals(organization.getVersion(), patch.getVersion())) {
                        throw new ApiProblemException(
                                HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
                    }
                    apply(organization, patch);
                    Organization saved = organizationRepository.saveAndFlush(organization);
                    auditLog.record(template);
                    return saved;
                }));
    }

    private static void apply(Organization organization, OrganizationProfilePatch patch) {
        if (patch.has(OrganizationPatch.LEGAL_NAME_AR)) {
            organization.setLegalNameAr(OrganizationAdminService.trimToNull(patch.getLegalNameAr()));
        }
        if (patch.has(OrganizationPatch.TAX_ID)) {
            organization.setTaxId(OrganizationAdminService.taxId(patch.getTaxId()));
        }
        if (patch.has(OrganizationPatch.PHONE)) {
            organization.setPhone(OrganizationAdminService.phone(patch.getPhone()));
        }
        if (patch.has(OrganizationPatch.EMAIL)) {
            organization.setEmail(OrganizationAdminService.email(patch.getEmail()));
        }
        if (patch.has(OrganizationPatch.ADDRESS_FR)) {
            organization.setAddressFr(OrganizationAdminService.trimToNull(patch.getAddressFr()));
        }
        if (patch.has(OrganizationPatch.ADDRESS_AR)) {
            organization.setAddressAr(OrganizationAdminService.trimToNull(patch.getAddressAr()));
        }
    }

    private Organization find(UUID organizationId) {
        return organizationRepository
                .findById(organizationId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.ORGANIZATION_NOT_FOUND));
    }
}
