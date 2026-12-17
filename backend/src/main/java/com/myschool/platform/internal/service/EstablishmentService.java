package com.myschool.platform.internal.service;

import static com.myschool.platform.internal.service.PlatformAuditActions.ESTABLISHMENT_CREATED;
import static com.myschool.platform.internal.service.PlatformAuditActions.ESTABLISHMENT_DELETED;
import static com.myschool.platform.internal.service.PlatformAuditActions.ESTABLISHMENT_UPDATED;
import static com.myschool.platform.internal.service.PlatformAuditActions.TARGET_ESTABLISHMENT;

import com.myschool.platform.Cycle;
import com.myschool.platform.internal.domain.Establishment;
import com.myschool.platform.internal.domain.EstablishmentRepository;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Establishments (F-101 step 2, design 6.6, AC-2, AC-10). Reads are tenant-filtered (404 for another
 * organization's id) and lists are limited to the caller's scope; writes are {@code OWNER}-only
 * (checked by the controller) and audited {@code establishment.*} (ids only, never names/phones).
 */
@Service
@RequiredArgsConstructor
public class EstablishmentService {

    static final String UNIQUE_NAME = "uq_establishment_tenant_name";
    static final Map<String, String> SORT_FIELDS = Map.of("createdAt", "createdAt", "nameFr", "nameFr");
    static final String[] READ_ROLES = {"OWNER", "DIRECTOR"};

    private final EstablishmentRepository repository;
    private final EstablishmentAccess establishmentAccess;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final Transactions transactions;

    /** One page of establishments. */
    public record EstablishmentPageView(List<Establishment> content, int page, int size, long totalElements) {}

    public EstablishmentPageView list(int page, int size, @Nullable String sort) {
        EstablishmentScope scope = establishmentAccess.scope(READ_ROLES);
        PageRequest request = PageRequest.of(page, size, sort(sort));
        return transactions.readOnly(() -> {
            Page<Establishment> result = switch (scope) {
                case EstablishmentScope.All all -> repository.findAll(request);
                case EstablishmentScope.Only only -> repository.findByIdIn(only.establishmentIds(), request);
            };
            return new EstablishmentPageView(result.getContent(), page, size, result.getTotalElements());
        });
    }

    public Establishment get(UUID establishmentId) {
        return transactions.readOnly(() -> find(establishmentId));
    }

    public Establishment create(EstablishmentData data) {
        AuditEntry template = AuditEntry.builder(ESTABLISHMENT_CREATED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_ESTABLISHMENT, null)
                .build();
        return auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    Establishment establishment = Establishment.builder()
                            .nameFr(nameFr(data.getNameFr()))
                            .nameAr(trimToNull(data.getNameAr()))
                            .cycles(cycles(data.getCycles()))
                            .addressFr(trimToNull(data.getAddressFr()))
                            .addressAr(trimToNull(data.getAddressAr()))
                            .phone(trimToNull(data.getPhone()))
                            .directorNameFr(trimToNull(data.getDirectorNameFr()))
                            .directorNameAr(trimToNull(data.getDirectorNameAr()))
                            .authorizationNumber(trimToNull(data.getAuthorizationNumber()))
                            .build();
                    checkUniqueName(establishment.getNameFr(), null);
                    Establishment saved = saveAndFlush(establishment);
                    auditLog.record(template.withTargetId(saved.getId()));
                    return saved;
                }));
    }

    public Establishment update(UUID establishmentId, EstablishmentData patch) {
        AuditEntry template = AuditEntry.builder(ESTABLISHMENT_UPDATED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_ESTABLISHMENT, establishmentId)
                .build();
        return auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    Establishment establishment = find(establishmentId);
                    checkVersion(establishment.getVersion(), patch.getVersion());
                    apply(establishment, patch);
                    if (patch.has(EstablishmentData.NAME_FR)) {
                        checkUniqueName(establishment.getNameFr(), establishmentId);
                    }
                    Establishment saved = saveAndFlush(establishment);
                    auditLog.record(template);
                    return saved;
                }));
    }

    /** Refused with {@code 409 establishment.inUse} when anything references it (design 3.6). */
    public void delete(UUID establishmentId, Long version) {
        AuditEntry template = AuditEntry.builder(ESTABLISHMENT_DELETED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_ESTABLISHMENT, establishmentId)
                .build();
        auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    Establishment establishment = find(establishmentId);
                    checkVersion(establishment.getVersion(), version);
                    try {
                        repository.delete(establishment);
                        repository.flush();
                    } catch (DataIntegrityViolationException e) {
                        throw DataIntegrity.inUseOr(e, ProblemCodes.ESTABLISHMENT_IN_USE);
                    }
                    auditLog.record(template);
                    return null;
                }));
    }

    // ---------------------------------------------------------------------------------- helpers

    private static void apply(Establishment establishment, EstablishmentData patch) {
        if (patch.has(EstablishmentData.NAME_FR)) {
            establishment.setNameFr(nameFr(patch.getNameFr()));
        }
        if (patch.has(EstablishmentData.NAME_AR)) {
            establishment.setNameAr(trimToNull(patch.getNameAr()));
        }
        if (patch.has(EstablishmentData.CYCLES)) {
            establishment.setCycles(cycles(patch.getCycles()));
        }
        if (patch.has(EstablishmentData.ADDRESS_FR)) {
            establishment.setAddressFr(trimToNull(patch.getAddressFr()));
        }
        if (patch.has(EstablishmentData.ADDRESS_AR)) {
            establishment.setAddressAr(trimToNull(patch.getAddressAr()));
        }
        if (patch.has(EstablishmentData.PHONE)) {
            establishment.setPhone(trimToNull(patch.getPhone()));
        }
        if (patch.has(EstablishmentData.DIRECTOR_NAME_FR)) {
            establishment.setDirectorNameFr(trimToNull(patch.getDirectorNameFr()));
        }
        if (patch.has(EstablishmentData.DIRECTOR_NAME_AR)) {
            establishment.setDirectorNameAr(trimToNull(patch.getDirectorNameAr()));
        }
        if (patch.has(EstablishmentData.AUTHORIZATION_NUMBER)) {
            establishment.setAuthorizationNumber(trimToNull(patch.getAuthorizationNumber()));
        }
    }

    private void checkUniqueName(String nameFr, @Nullable UUID excludedId) {
        if (repository.existsByNameFr(nameFr, excludedId)) {
            throw ApiProblemException.conflict(ProblemCodes.ESTABLISHMENT_DUPLICATE_NAME);
        }
    }

    private Establishment saveAndFlush(Establishment establishment) {
        try {
            return repository.saveAndFlush(establishment);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_NAME)) {
                throw ApiProblemException.conflict(ProblemCodes.ESTABLISHMENT_DUPLICATE_NAME);
            }
            throw e;
        }
    }

    private Establishment find(UUID establishmentId) {
        return repository
                .findById(establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND));
    }

    static void checkVersion(Long current, @Nullable Long expected) {
        if (expected == null || !Objects.equals(current, expected)) {
            throw new ApiProblemException(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
        }
    }

    static String nameFr(@Nullable String value) {
        String name = trimToNull(value);
        if (name == null) {
            throw new FieldValidationException(EstablishmentData.NAME_FR, ProblemCodes.VALIDATION_REQUIRED);
        }
        return name;
    }

    /** Sorted (enum order) and distinct; at least one (AC-2). */
    static List<Cycle> cycles(@Nullable Collection<Cycle> values) {
        TreeSet<Cycle> cycles = new TreeSet<>();
        if (values != null) {
            values.stream().filter(Objects::nonNull).forEach(cycles::add);
        }
        if (cycles.isEmpty()) {
            throw new FieldValidationException(EstablishmentData.CYCLES, ProblemCodes.VALIDATION_REQUIRED);
        }
        return new ArrayList<>(cycles);
    }

    static Sort sort(@Nullable String sort) {
        String value = sort == null ? "createdAt,asc" : sort;
        String[] parts = value.split(",");
        String field = parts.length == 2 ? SORT_FIELDS.get(parts[0]) : null;
        if (field == null || !("asc".equals(parts[1]) || "desc".equals(parts[1]))) {
            throw new FieldValidationException("sort", ProblemCodes.VALIDATION_INVALID);
        }
        Sort.Direction direction = "asc".equals(parts[1]) ? Sort.Direction.ASC : Sort.Direction.DESC;
        return Sort.by(direction, field).and(Sort.by(Sort.Direction.ASC, "id"));
    }

    static @Nullable String trimToNull(@Nullable String value) {
        return OrganizationAdminService.trimToNull(value);
    }
}
