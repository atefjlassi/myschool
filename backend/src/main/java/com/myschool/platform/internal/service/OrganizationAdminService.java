package com.myschool.platform.internal.service;

import static com.myschool.platform.internal.service.PlatformAuditActions.ORGANIZATION_CREATED;
import static com.myschool.platform.internal.service.PlatformAuditActions.ORGANIZATION_STATUS_CHANGED;
import static com.myschool.platform.internal.service.PlatformAuditActions.ORGANIZATION_UPDATED;
import static com.myschool.platform.internal.service.PlatformAuditActions.TARGET_ORGANIZATION;

import com.myschool.platform.ActiveStudentCounts;
import com.myschool.platform.OrganizationStatus;
import com.myschool.platform.OrganizationStatusChanged;
import com.myschool.platform.internal.domain.Organization;
import com.myschool.platform.internal.domain.OrganizationRepository;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import jakarta.persistence.criteria.Predicate;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Platform console: organization lifecycle (F-004 AC-1, AC-7, AC-10, AC-13, AC-19). Every method runs
 * in {@code runAsPlatform} (PLATFORM_ADMIN, audited {@code platform.access}); writes are wrapped in
 * {@link AuditLog#guard} and record their business event in the same transaction. Not
 * {@code @Transactional}: the failure event is written after the rollback.
 */
@Service
@RequiredArgsConstructor
public class OrganizationAdminService {

    static final String REASON_LIST = "platform console: list organizations";
    static final String REASON_GET = "platform console: view organization";
    static final String REASON_CREATE = "platform console: create organization";
    static final String REASON_UPDATE = "platform console: update organization";
    static final String REASON_STATUS = "platform console: change organization status";

    static final Pattern TAX_ID = Pattern.compile("^[0-9A-Z/ .-]{1,20}$");
    static final Pattern PHONE = Pattern.compile("^\\+[1-9][0-9]{7,14}$");
    static final Map<String, String> SORT_FIELDS =
            Map.of("createdAt", "createdAt", "legalNameFr", "legalNameFr", "planExpiresOn", "planExpiresOn");

    private static final String UNIQUE_VIOLATION = "23505";

    private final OrganizationRepository organizationRepository;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final ApplicationEventPublisher events;
    private final ObjectProvider<ActiveStudentCounts> activeStudentCounts;
    private final Clock clock;

    // ------------------------------------------------------------------------------------ reads

    public OrganizationListView list(
            @Nullable Collection<OrganizationStatus> statuses, @Nullable String q, int page, int size, String sort) {
        PageRequest pageRequest = PageRequest.of(page, size, sort(sort));
        Specification<Organization> specification = filter(statuses, q);
        return tenantContext.runAsPlatform(REASON_LIST, () -> {
            Page<Organization> result = organizationRepository.findAll(specification, pageRequest);
            Map<UUID, Integer> counts =
                    counts(result.getContent().stream().map(Organization::getId).toList());
            List<OrganizationView> content = result.getContent().stream()
                    .map(o -> new OrganizationView(o, counts.getOrDefault(o.getId(), 0)))
                    .toList();
            return new OrganizationListView(content, page, size, result.getTotalElements());
        });
    }

    public OrganizationView get(UUID organizationId) {
        return tenantContext.runAsPlatform(REASON_GET, () -> view(find(organizationId)));
    }

    // ----------------------------------------------------------------------------------- writes

    /** AC-1: status {@code TRIAL}, unique slug from the FR legal name. */
    public OrganizationView create(OrganizationCreateCommand command) {
        AuditEntry template = AuditEntry.builder(ORGANIZATION_CREATED)
                .target(TARGET_ORGANIZATION, null)
                .build();
        return auditLog.guard(
                template,
                () -> tenantContext.runAsPlatform(REASON_CREATE, () -> {
                    String legalNameFr =
                            required(OrganizationPatch.LEGAL_NAME_FR, trimToNull(command.getLegalNameFr()));
                    String base = SlugGenerator.base(legalNameFr);
                    String slug = SlugGenerator.firstFree(base, organizationRepository.findSlugFamily(base))
                            .orElseThrow(OrganizationAdminService::slugTaken);
                    Organization organization = Organization.builder()
                            .slug(slug)
                            .legalNameFr(legalNameFr)
                            .legalNameAr(trimToNull(command.getLegalNameAr()))
                            .taxId(taxId(command.getTaxId()))
                            .phone(phone(command.getPhone()))
                            .email(email(command.getEmail()))
                            .addressFr(trimToNull(command.getAddressFr()))
                            .addressAr(trimToNull(command.getAddressAr()))
                            .status(OrganizationStatus.TRIAL)
                            .statusChangedAt(Instant.now(clock))
                            .planMaxStudents(
                                    required(OrganizationPatch.PLAN_MAX_STUDENTS, command.getPlanMaxStudents()))
                            .planExpiresOn(required(OrganizationPatch.PLAN_EXPIRES_ON, command.getPlanExpiresOn()))
                            .build();
                    Organization saved = saveAndFlush(organization);
                    auditLog.record(AuditEntry.builder(ORGANIZATION_CREATED)
                            .tenantId(saved.getId())
                            .target(TARGET_ORGANIZATION, saved.getId())
                            .build());
                    return view(saved);
                }));
    }

    /** Merge-patch of legal info, contacts and plan (status excluded). */
    public OrganizationView update(UUID organizationId, OrganizationPatch patch) {
        AuditEntry template = AuditEntry.builder(ORGANIZATION_UPDATED)
                .tenantId(organizationId)
                .target(TARGET_ORGANIZATION, organizationId)
                .build();
        return auditLog.guard(
                template,
                () -> tenantContext.runAsPlatform(REASON_UPDATE, () -> {
                    Organization organization = find(organizationId);
                    if (organization.getStatus() == OrganizationStatus.ARCHIVED) {
                        throw new ApiProblemException(
                                HttpStatus.CONFLICT, ProblemCodes.ORGANIZATION_READ_ONLY, "Archived organization");
                    }
                    checkVersion(organization, patch.getVersion());
                    apply(organization, patch);
                    Organization saved = saveAndFlush(organization);
                    auditLog.record(template);
                    return view(saved);
                }));
    }

    /** AC-7: state machine; any other transition, including the same status, is a 409. */
    public OrganizationView changeStatus(UUID organizationId, OrganizationStatus target, Long version) {
        AuditEntry template = AuditEntry.builder(ORGANIZATION_STATUS_CHANGED)
                .tenantId(organizationId)
                .target(TARGET_ORGANIZATION, organizationId)
                .build();
        return auditLog.guard(
                template,
                () -> tenantContext.runAsPlatform(REASON_STATUS, () -> {
                    Organization organization = find(organizationId);
                    checkVersion(organization, version);
                    OrganizationStatus from = organization.getStatus();
                    if (!from.canTransitionTo(target)) {
                        throw new ApiProblemException(
                                HttpStatus.CONFLICT,
                                ProblemCodes.ORGANIZATION_INVALID_TRANSITION,
                                "Invalid transition " + from + "->" + target);
                    }
                    Instant now = Instant.now(clock);
                    organization.setStatus(target);
                    organization.setStatusChangedAt(now);
                    Organization saved = organizationRepository.saveAndFlush(organization);
                    auditLog.record(AuditEntry.builder(ORGANIZATION_STATUS_CHANGED)
                            .tenantId(organizationId)
                            .target(TARGET_ORGANIZATION, organizationId)
                            .reason(from + "->" + target)
                            .build());
                    events.publishEvent(new OrganizationStatusChanged(organizationId, from, target, now));
                    return view(saved);
                }));
    }

    // ---------------------------------------------------------------------------------- helpers

    private void apply(Organization organization, OrganizationPatch patch) {
        if (patch.has(OrganizationPatch.SLUG)) {
            String slug = required(OrganizationPatch.SLUG, patch.getSlug());
            if (!slug.equals(organization.getSlug())) {
                if (organization.getStatus() != OrganizationStatus.TRIAL) {
                    throw new ApiProblemException(
                            HttpStatus.CONFLICT, ProblemCodes.ORGANIZATION_SLUG_LOCKED, "Slug locked after trial");
                }
                if (!SlugGenerator.isValid(slug)) {
                    throw new FieldValidationException(OrganizationPatch.SLUG, ProblemCodes.VALIDATION_FORMAT);
                }
                if (organizationRepository.existsBySlug(slug)) {
                    throw slugTaken();
                }
                organization.setSlug(slug);
            }
        }
        if (patch.has(OrganizationPatch.LEGAL_NAME_FR)) {
            organization.setLegalNameFr(required(OrganizationPatch.LEGAL_NAME_FR, trimToNull(patch.getLegalNameFr())));
        }
        if (patch.has(OrganizationPatch.LEGAL_NAME_AR)) {
            organization.setLegalNameAr(trimToNull(patch.getLegalNameAr()));
        }
        if (patch.has(OrganizationPatch.TAX_ID)) {
            organization.setTaxId(taxId(patch.getTaxId()));
        }
        if (patch.has(OrganizationPatch.PHONE)) {
            organization.setPhone(phone(patch.getPhone()));
        }
        if (patch.has(OrganizationPatch.EMAIL)) {
            organization.setEmail(email(patch.getEmail()));
        }
        if (patch.has(OrganizationPatch.ADDRESS_FR)) {
            organization.setAddressFr(trimToNull(patch.getAddressFr()));
        }
        if (patch.has(OrganizationPatch.ADDRESS_AR)) {
            organization.setAddressAr(trimToNull(patch.getAddressAr()));
        }
        if (patch.has(OrganizationPatch.PLAN_MAX_STUDENTS)) {
            organization.setPlanMaxStudents(required(OrganizationPatch.PLAN_MAX_STUDENTS, patch.getPlanMaxStudents()));
        }
        if (patch.has(OrganizationPatch.PLAN_EXPIRES_ON)) {
            organization.setPlanExpiresOn(required(OrganizationPatch.PLAN_EXPIRES_ON, patch.getPlanExpiresOn()));
        }
    }

    private Organization saveAndFlush(Organization organization) {
        try {
            return organizationRepository.saveAndFlush(organization);
        } catch (DataIntegrityViolationException e) {
            if (e.getMostSpecificCause() instanceof SQLException sql && UNIQUE_VIOLATION.equals(sql.getSQLState())) {
                throw slugTaken();
            }
            throw e;
        }
    }

    private Organization find(UUID organizationId) {
        return organizationRepository
                .findById(organizationId)
                .orElseThrow(() -> new ApiProblemException(
                        HttpStatus.NOT_FOUND, ProblemCodes.ORGANIZATION_NOT_FOUND, "Organization not found"));
    }

    private OrganizationView view(Organization organization) {
        return new OrganizationView(
                organization, counts(List.of(organization.getId())).getOrDefault(organization.getId(), 0));
    }

    private Map<UUID, Integer> counts(Collection<UUID> organizationIds) {
        ActiveStudentCounts provider = activeStudentCounts.getIfAvailable();
        return provider == null || organizationIds.isEmpty() ? Map.of() : provider.countActive(organizationIds);
    }

    private static void checkVersion(Organization organization, Long version) {
        if (version == null || !Objects.equals(organization.getVersion(), version)) {
            throw new ApiProblemException(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
        }
    }

    static Specification<Organization> filter(@Nullable Collection<OrganizationStatus> statuses, @Nullable String q) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (statuses != null && !statuses.isEmpty()) {
                predicates.add(root.get("status").in(statuses));
            }
            String term = trimToNull(q);
            if (term != null) {
                String pattern = "%" + escapeLike(term.toLowerCase(Locale.ROOT)) + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.<String>get("legalNameFr")), pattern, '\\'),
                        cb.like(cb.lower(root.<String>get("legalNameAr")), pattern, '\\'),
                        cb.like(root.<String>get("slug"), pattern, '\\')));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    /** {@code field,asc|desc} from the contract's whitelist (validated by the generated interface). */
    static Sort sort(String sort) {
        String value = sort == null ? "createdAt,desc" : sort;
        String[] parts = value.split(",");
        String field = parts.length == 2 ? SORT_FIELDS.get(parts[0]) : null;
        if (field == null || !("asc".equals(parts[1]) || "desc".equals(parts[1]))) {
            throw new FieldValidationException("sort", ProblemCodes.VALIDATION_INVALID);
        }
        Sort.Direction direction = "asc".equals(parts[1]) ? Sort.Direction.ASC : Sort.Direction.DESC;
        return Sort.by(direction, field).and(Sort.by(Sort.Direction.ASC, "id"));
    }

    static String escapeLike(String term) {
        return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static <T> T required(String field, @Nullable T value) {
        if (value == null) {
            throw new FieldValidationException(field, ProblemCodes.VALIDATION_REQUIRED);
        }
        return value;
    }

    private static @Nullable String taxId(@Nullable String value) {
        String taxId = trimToNull(value);
        if (taxId == null) {
            return null;
        }
        taxId = taxId.toUpperCase(Locale.ROOT);
        if (!TAX_ID.matcher(taxId).matches()) {
            throw new FieldValidationException(OrganizationPatch.TAX_ID, ProblemCodes.VALIDATION_FORMAT);
        }
        return taxId;
    }

    private static String phone(@Nullable String value) {
        String phone = required(OrganizationPatch.PHONE, trimToNull(value));
        if (!PHONE.matcher(phone).matches()) {
            throw new FieldValidationException(OrganizationPatch.PHONE, ProblemCodes.VALIDATION_FORMAT);
        }
        return phone;
    }

    private static @Nullable String email(@Nullable String value) {
        String email = trimToNull(value);
        return email == null ? null : email.toLowerCase(Locale.ROOT);
    }

    static @Nullable String trimToNull(@Nullable String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static ApiProblemException slugTaken() {
        return new ApiProblemException(HttpStatus.CONFLICT, ProblemCodes.ORGANIZATION_SLUG_TAKEN, "Slug taken");
    }
}
