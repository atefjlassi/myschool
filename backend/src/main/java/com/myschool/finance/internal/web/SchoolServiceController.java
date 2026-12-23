package com.myschool.finance.internal.web;

import com.myschool.api.SchoolServicesApi;
import com.myschool.api.model.SchoolService;
import com.myschool.api.model.SchoolServiceCreateRequest;
import com.myschool.api.model.SchoolServiceList;
import com.myschool.api.model.SchoolServiceType;
import com.myschool.api.model.SchoolServiceUpdateRequest;
import com.myschool.finance.internal.service.SchoolServiceService;
import com.myschool.finance.internal.service.SchoolServiceService.SchoolServiceData;
import com.myschool.shared.web.PresentFieldsAdvice;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code /api/v1/establishments/{establishmentId}/school-services/**} (F-101 step 6, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class SchoolServiceController implements SchoolServicesApi {

    private final SchoolServiceService schoolServiceService;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<SchoolServiceList> listSchoolServices(UUID establishmentId) {
        return ResponseEntity.ok(new SchoolServiceList()
                .content(schoolServiceService.list(establishmentId).stream()
                        .map(SchoolServiceController::toDto)
                        .toList()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<SchoolService> createSchoolService(UUID establishmentId, SchoolServiceCreateRequest request) {
        SchoolServiceData data = SchoolServiceData.builder()
                .type(type(request.getType()))
                .nameFr(request.getNameFr())
                .nameAr(request.getNameAr())
                .present(Set.of())
                .build();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(toDto(schoolServiceService.create(establishmentId, data)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<SchoolService> updateSchoolService(
            UUID establishmentId, UUID schoolServiceId, SchoolServiceUpdateRequest request) {
        SchoolServiceData patch = SchoolServiceData.builder()
                .version(request.getVersion())
                .present(PresentFieldsAdvice.present())
                .type(type(request.getType()))
                .nameFr(request.getNameFr())
                .nameAr(request.getNameAr())
                .active(request.getActive())
                .build();
        return ResponseEntity.ok(toDto(schoolServiceService.update(establishmentId, schoolServiceId, patch)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Void> deleteSchoolService(UUID establishmentId, UUID schoolServiceId, Long version) {
        schoolServiceService.delete(establishmentId, schoolServiceId, version);
        return ResponseEntity.noContent().build();
    }

    private static com.myschool.finance.SchoolServiceType type(SchoolServiceType type) {
        return type == null ? null : com.myschool.finance.SchoolServiceType.valueOf(type.getValue());
    }

    static SchoolService toDto(com.myschool.finance.internal.domain.SchoolService s) {
        return new SchoolService()
                .id(s.getId())
                .establishmentId(s.getEstablishmentId())
                .type(SchoolServiceType.fromValue(s.getType().name()))
                .nameFr(s.getNameFr())
                .nameAr(s.getNameAr())
                .active(s.getActive())
                .version(s.getVersion());
    }
}
