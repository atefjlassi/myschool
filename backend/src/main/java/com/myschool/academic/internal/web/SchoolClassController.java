package com.myschool.academic.internal.web;

import com.myschool.academic.internal.service.SchoolClassService;
import com.myschool.academic.internal.service.SchoolClassService.NewClass;
import com.myschool.academic.internal.service.SchoolClassService.SchoolClassPatch;
import com.myschool.api.SchoolClassesApi;
import com.myschool.api.model.SchoolClass;
import com.myschool.api.model.SchoolClassBatchRequest;
import com.myschool.api.model.SchoolClassList;
import com.myschool.api.model.SchoolClassUpdateRequest;
import com.myschool.shared.web.PresentFieldsAdvice;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code …/academic-years/{academicYearId}/school-classes/**} (F-101 step 5, ADR-0014 scope). */
@RestController
@RequiredArgsConstructor
class SchoolClassController implements SchoolClassesApi {

    private final SchoolClassService schoolClassService;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<SchoolClassList> listSchoolClasses(UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(
                AcademicWebMapper.toClassList(schoolClassService.list(establishmentId, academicYearId)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<SchoolClassList> createSchoolClasses(
            UUID establishmentId, UUID academicYearId, SchoolClassBatchRequest request) {
        List<NewClass> classes = request.getClasses().stream()
                .map(item -> item == null
                        ? new NewClass(null, null, null)
                        : new NewClass(item.getOfferedLevelId(), item.getName(), item.getCapacity()))
                .toList();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(AcademicWebMapper.toClassList(
                        schoolClassService.create(establishmentId, academicYearId, classes)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<SchoolClass> updateSchoolClass(
            UUID establishmentId, UUID academicYearId, UUID schoolClassId, SchoolClassUpdateRequest request) {
        SchoolClassPatch patch = SchoolClassPatch.builder()
                .version(request.getVersion())
                .name(request.getName())
                .namePresent(PresentFieldsAdvice.present().contains("name"))
                .activePresent(PresentFieldsAdvice.present().contains("active"))
                .capacityPresent(PresentFieldsAdvice.present().contains("capacity"))
                .capacity(request.getCapacity())
                .active(request.getActive())
                .build();
        return ResponseEntity.ok(AcademicWebMapper.toDto(
                schoolClassService.update(establishmentId, academicYearId, schoolClassId, patch)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Void> deleteSchoolClass(
            UUID establishmentId, UUID academicYearId, UUID schoolClassId, Long version) {
        schoolClassService.delete(establishmentId, academicYearId, schoolClassId, version);
        return ResponseEntity.noContent().build();
    }
}
