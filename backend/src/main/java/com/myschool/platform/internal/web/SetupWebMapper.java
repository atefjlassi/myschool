package com.myschool.platform.internal.web;

import com.myschool.api.model.Cycle;
import com.myschool.api.model.EstablishmentCreateRequest;
import com.myschool.api.model.EstablishmentPage;
import com.myschool.api.model.EstablishmentSetupProgress;
import com.myschool.api.model.EstablishmentUpdateRequest;
import com.myschool.api.model.OrganizationProfile;
import com.myschool.api.model.OrganizationProfileUpdateRequest;
import com.myschool.api.model.OrganizationStatus;
import com.myschool.api.model.PageMetadata;
import com.myschool.api.model.SetupProgress;
import com.myschool.api.model.SetupStep;
import com.myschool.api.model.SetupStepRef;
import com.myschool.api.model.SetupStepStatus;
import com.myschool.platform.internal.domain.Establishment;
import com.myschool.platform.internal.domain.Organization;
import com.myschool.platform.internal.service.EstablishmentData;
import com.myschool.platform.internal.service.EstablishmentService.EstablishmentPageView;
import com.myschool.platform.internal.service.OrganizationProfilePatch;
import com.myschool.platform.internal.service.SetupProgressService.ProgressView;
import com.myschool.platform.internal.service.SetupProgressService.StepStatus;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;

/** Generated OpenAPI DTOs to/from platform types for F-101 (organization profile, establishments, setup). */
final class SetupWebMapper {

    private SetupWebMapper() {}

    // ------------------------------------------------------------------- organization profile

    static OrganizationProfile toProfile(Organization o) {
        return new OrganizationProfile()
                .id(o.getId())
                .legalNameFr(o.getLegalNameFr())
                .legalNameAr(o.getLegalNameAr())
                .taxId(o.getTaxId())
                .phone(o.getPhone())
                .email(o.getEmail())
                .addressFr(o.getAddressFr())
                .addressAr(o.getAddressAr())
                .status(OrganizationStatus.fromValue(o.getStatus().name()))
                .updatedAt(utc(o.getUpdatedAt()))
                .version(o.getVersion());
    }

    static OrganizationProfilePatch toPatch(OrganizationProfileUpdateRequest request, Set<String> present) {
        return OrganizationProfilePatch.builder()
                .version(request.getVersion())
                .present(Set.copyOf(present))
                .legalNameAr(request.getLegalNameAr())
                .taxId(request.getTaxId())
                .phone(request.getPhone())
                .email(request.getEmail())
                .addressFr(request.getAddressFr())
                .addressAr(request.getAddressAr())
                .build();
    }

    // --------------------------------------------------------------------------- establishments

    static com.myschool.api.model.Establishment toDto(Establishment e) {
        return new com.myschool.api.model.Establishment()
                .id(e.getId())
                .nameFr(e.getNameFr())
                .nameAr(e.getNameAr())
                .cycles(e.getCycles().stream()
                        .map(c -> Cycle.fromValue(c.name()))
                        .toList())
                .addressFr(e.getAddressFr())
                .addressAr(e.getAddressAr())
                .phone(e.getPhone())
                .directorNameFr(e.getDirectorNameFr())
                .directorNameAr(e.getDirectorNameAr())
                .authorizationNumber(e.getAuthorizationNumber())
                .createdAt(utc(e.getCreatedAt()))
                .updatedAt(utc(e.getUpdatedAt()))
                .version(e.getVersion());
    }

    static EstablishmentPage toPage(EstablishmentPageView view) {
        int totalPages = view.size() == 0 ? 0 : (int) Math.ceil((double) view.totalElements() / view.size());
        return new EstablishmentPage()
                .content(view.content().stream().map(SetupWebMapper::toDto).toList())
                .page(new PageMetadata(view.page(), view.size(), view.totalElements(), totalPages));
    }

    static EstablishmentData toData(EstablishmentCreateRequest r) {
        return EstablishmentData.builder()
                .nameFr(r.getNameFr())
                .nameAr(r.getNameAr())
                .cycles(cycles(r.getCycles()))
                .addressFr(r.getAddressFr())
                .addressAr(r.getAddressAr())
                .phone(r.getPhone())
                .directorNameFr(r.getDirectorNameFr())
                .directorNameAr(r.getDirectorNameAr())
                .authorizationNumber(r.getAuthorizationNumber())
                .build();
    }

    static EstablishmentData toData(EstablishmentUpdateRequest r, Set<String> present) {
        return EstablishmentData.builder()
                .version(r.getVersion())
                .present(Set.copyOf(present))
                .nameFr(r.getNameFr())
                .nameAr(r.getNameAr())
                .cycles(cycles(r.getCycles()))
                .addressFr(r.getAddressFr())
                .addressAr(r.getAddressAr())
                .phone(r.getPhone())
                .directorNameFr(r.getDirectorNameFr())
                .directorNameAr(r.getDirectorNameAr())
                .authorizationNumber(r.getAuthorizationNumber())
                .build();
    }

    private static List<com.myschool.platform.Cycle> cycles(List<Cycle> cycles) {
        return cycles == null
                ? null
                : cycles.stream()
                        .map(c -> c == null ? null : com.myschool.platform.Cycle.valueOf(c.getValue()))
                        .toList();
    }

    // ------------------------------------------------------------------------------------ setup

    static SetupProgress toProgress(ProgressView view) {
        SetupProgress progress = new SetupProgress()
                .completed(view.completed())
                .completedAt(utc(view.completedAt()))
                .organizationSteps(view.organizationSteps().stream()
                        .map(SetupWebMapper::toStatus)
                        .toList())
                .establishments(view.establishments().stream()
                        .map(e -> new EstablishmentSetupProgress()
                                .establishmentId(e.establishmentId())
                                .nameFr(e.nameFr())
                                .nameAr(e.nameAr())
                                .steps(e.steps().stream()
                                        .map(SetupWebMapper::toStatus)
                                        .toList()))
                        .toList());
        if (view.nextStep() != null) {
            progress.nextStep(new SetupStepRef()
                    .step(SetupStep.fromValue(view.nextStep().step().name()))
                    .establishmentId(view.nextStep().establishmentId()));
        }
        return progress;
    }

    static com.myschool.platform.SetupStep toStep(SetupStep step) {
        return com.myschool.platform.SetupStep.valueOf(step.getValue());
    }

    private static SetupStepStatus toStatus(StepStatus status) {
        return new SetupStepStatus()
                .step(SetupStep.fromValue(status.step().name()))
                .completedAt(utc(status.completedAt()));
    }

    static OffsetDateTime utc(Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }
}
