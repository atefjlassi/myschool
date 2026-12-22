package com.myschool.academic.internal.web;

import com.myschool.academic.internal.service.AcademicOverviewService;
import com.myschool.academic.internal.service.AcademicYearService;
import com.myschool.api.AcademicYearsApi;
import com.myschool.api.model.AcademicOverview;
import com.myschool.api.model.AcademicYear;
import com.myschool.api.model.AcademicYearList;
import com.myschool.api.model.AcademicYearRequest;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code /api/v1/establishments/{establishmentId}/academic-years/**} (F-101 step 3, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class AcademicYearController implements AcademicYearsApi {

    private final AcademicYearService academicYearService;
    private final AcademicOverviewService academicOverviewService;

    /** Home page (F-102 AC-37); the service narrows it to the caller's establishments. */
    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<AcademicOverview> getAcademicOverview() {
        var overview = academicOverviewService.overview();
        return ResponseEntity.ok(new AcademicOverview()
                .academicYearLabel(overview.yearLabel())
                .activeClassCount(overview.activeClassCount()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<AcademicYearList> listAcademicYears(UUID establishmentId) {
        return ResponseEntity.ok(AcademicWebMapper.toYearList(academicYearService.list(establishmentId)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<AcademicYear> createAcademicYear(UUID establishmentId, AcademicYearRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(AcademicWebMapper.toDto(
                        academicYearService.create(establishmentId, AcademicWebMapper.toCommand(request))));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<AcademicYear> getAcademicYear(UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(AcademicWebMapper.toDto(academicYearService.get(establishmentId, academicYearId)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<AcademicYear> replaceAcademicYear(
            UUID establishmentId, UUID academicYearId, AcademicYearRequest request) {
        return ResponseEntity.ok(AcademicWebMapper.toDto(
                academicYearService.replace(establishmentId, academicYearId, AcademicWebMapper.toCommand(request))));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Void> deleteAcademicYear(UUID establishmentId, UUID academicYearId, Long version) {
        academicYearService.delete(establishmentId, academicYearId, version);
        return ResponseEntity.noContent().build();
    }
}
