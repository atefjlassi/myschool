package com.myschool.academic.internal.web;

import com.myschool.academic.internal.service.OfferedLevelService;
import com.myschool.academic.internal.service.OfferedLevelService.OfferedLevelPatch;
import com.myschool.academic.internal.service.OfferedLevelService.Selection;
import com.myschool.api.OfferedLevelsApi;
import com.myschool.api.model.OfferedLevel;
import com.myschool.api.model.OfferedLevelList;
import com.myschool.api.model.OfferedLevelSelection;
import com.myschool.api.model.OfferedLevelUpdateRequest;
import com.myschool.shared.web.PresentFieldsAdvice;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code …/academic-years/{academicYearId}/offered-levels/**} (F-101 step 4, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class OfferedLevelController implements OfferedLevelsApi {

    private final OfferedLevelService offeredLevelService;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<OfferedLevelList> listOfferedLevels(UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(
                AcademicWebMapper.toLevelList(offeredLevelService.list(establishmentId, academicYearId)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<OfferedLevelList> setOfferedLevels(
            UUID establishmentId, UUID academicYearId, OfferedLevelSelection request) {
        List<Selection> selection = request.getLevels().stream()
                .map(item -> item == null
                        ? new Selection(null, List.of())
                        : new Selection(item.getCatalogLevelId(), item.getCatalogSectionIds()))
                .toList();
        return ResponseEntity.ok(
                AcademicWebMapper.toLevelList(offeredLevelService.set(establishmentId, academicYearId, selection)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<OfferedLevel> updateOfferedLevel(
            UUID establishmentId, UUID academicYearId, UUID offeredLevelId, OfferedLevelUpdateRequest request) {
        OfferedLevelPatch patch = OfferedLevelPatch.builder()
                .version(request.getVersion())
                .present(PresentFieldsAdvice.present())
                .labelFr(request.getLabelFr())
                .labelAr(request.getLabelAr())
                .shortCode(request.getShortCode())
                .active(request.getActive())
                .build();
        return ResponseEntity.ok(AcademicWebMapper.toDto(
                offeredLevelService.update(establishmentId, academicYearId, offeredLevelId, patch)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Void> deleteOfferedLevel(
            UUID establishmentId, UUID academicYearId, UUID offeredLevelId, Long version) {
        offeredLevelService.delete(establishmentId, academicYearId, offeredLevelId, version);
        return ResponseEntity.noContent().build();
    }
}
