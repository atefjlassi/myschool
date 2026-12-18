package com.myschool.finance.internal.service;

import com.myschool.finance.SchoolServiceApi;
import com.myschool.finance.SchoolServiceRef;
import com.myschool.finance.SchoolServiceType;
import com.myschool.finance.internal.domain.SchoolService;
import com.myschool.finance.internal.domain.SchoolServiceRepository;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * School services of an establishment (F-101 step 6, design 6.5). Establishment scope checked by the
 * controller; lookups are nested (404 {@code service.notFound} on mismatch). Not audited (design 9).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SchoolServiceService implements SchoolServiceApi {

    static final int MAX_SERVICES = 50;
    static final String UNIQUE_NAME = "uq_school_service_establishment_name";
    static final List<String> REQUIRED_ON_PATCH = List.of("type", "nameFr", "active");

    private final SchoolServiceRepository repository;
    private final EstablishmentApi establishmentApi;

    /** Create or merge-patch data ({@code present} = properties sent, used by the patch). */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SchoolServiceData {
        private Long version;
        private Set<String> present;
        private SchoolServiceType type;
        private String nameFr;
        private String nameAr;
        private Boolean active;

        boolean has(String property) {
            return present != null && present.contains(property);
        }

        @Nullable
        Object value(String property) {
            return switch (property) {
                case "type" -> type;
                case "nameFr" -> nameFr;
                case "active" -> active;
                default -> throw new IllegalArgumentException(property);
            };
        }
    }

    @Override
    public List<SchoolServiceRef> findActive(UUID establishmentId) {
        return repository.findByEstablishmentIdAndActiveTrueOrderBySortOrderAscIdAsc(establishmentId).stream()
                .map(s -> new SchoolServiceRef(
                        s.getId(), s.getEstablishmentId(), s.getType(), s.getNameFr(), s.getNameAr()))
                .toList();
    }

    public List<SchoolService> list(UUID establishmentId) {
        requireEstablishment(establishmentId);
        return repository.findByEstablishmentIdOrderBySortOrderAscIdAsc(establishmentId);
    }

    @Transactional
    public SchoolService create(UUID establishmentId, SchoolServiceData data) {
        requireEstablishment(establishmentId);
        if (data.getType() == null) {
            throw new FieldValidationException("type", ProblemCodes.VALIDATION_REQUIRED);
        }
        String nameFr = nameFr(data.getNameFr());
        if (repository.countByEstablishmentId(establishmentId) >= MAX_SERVICES) {
            throw ApiProblemException.conflict(ProblemCodes.COLLECTION_LIMIT_EXCEEDED);
        }
        checkUniqueName(establishmentId, nameFr, null);
        return saveAndFlush(SchoolService.builder()
                .establishmentId(establishmentId)
                .type(data.getType())
                .nameFr(nameFr)
                .nameAr(trimToNull(data.getNameAr()))
                .active(true)
                .sortOrder(repository.maxSortOrder(establishmentId) + 1)
                .build());
    }

    @Transactional
    public SchoolService update(UUID establishmentId, UUID schoolServiceId, SchoolServiceData patch) {
        SchoolService service = find(establishmentId, schoolServiceId);
        if (patch.getVersion() == null || !Objects.equals(service.getVersion(), patch.getVersion())) {
            throw new ApiProblemException(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
        }
        for (String required : REQUIRED_ON_PATCH) {
            if (patch.has(required) && patch.value(required) == null) {
                throw new FieldValidationException(required, ProblemCodes.VALIDATION_REQUIRED);
            }
        }
        if (patch.getType() != null) {
            service.setType(patch.getType());
        }
        if (patch.getNameFr() != null) {
            String nameFr = nameFr(patch.getNameFr());
            checkUniqueName(establishmentId, nameFr, schoolServiceId);
            service.setNameFr(nameFr);
        }
        if (patch.has("nameAr")) {
            service.setNameAr(trimToNull(patch.getNameAr()));
        }
        if (patch.getActive() != null) {
            service.setActive(patch.getActive());
        }
        return saveAndFlush(service);
    }

    /** {@code 409 service.inUse} once something (F-104 subscriptions) references the service. */
    @Transactional
    public void delete(UUID establishmentId, UUID schoolServiceId, Long version) {
        SchoolService service = find(establishmentId, schoolServiceId);
        if (version == null || !Objects.equals(service.getVersion(), version)) {
            throw new ApiProblemException(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
        }
        try {
            repository.delete(service);
            repository.flush();
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.inUseOr(e, ProblemCodes.SERVICE_IN_USE);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private void requireEstablishment(UUID establishmentId) {
        if (!establishmentApi.exists(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
    }

    private SchoolService find(UUID establishmentId, UUID schoolServiceId) {
        requireEstablishment(establishmentId);
        return repository
                .findByIdAndEstablishmentId(schoolServiceId, establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.SERVICE_NOT_FOUND));
    }

    private void checkUniqueName(UUID establishmentId, String nameFr, @Nullable UUID excludedId) {
        if (repository.existsNameFr(establishmentId, nameFr, excludedId)) {
            throw ApiProblemException.conflict(ProblemCodes.SERVICE_DUPLICATE_NAME);
        }
    }

    private SchoolService saveAndFlush(SchoolService service) {
        try {
            return repository.saveAndFlush(service);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_NAME)) {
                throw ApiProblemException.conflict(ProblemCodes.SERVICE_DUPLICATE_NAME);
            }
            throw e;
        }
    }

    private static String nameFr(@Nullable String value) {
        String name = trimToNull(value);
        if (name == null) {
            throw new FieldValidationException("nameFr", ProblemCodes.VALIDATION_REQUIRED);
        }
        return name;
    }

    private static @Nullable String trimToNull(@Nullable String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
