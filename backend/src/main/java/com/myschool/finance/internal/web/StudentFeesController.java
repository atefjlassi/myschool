package com.myschool.finance.internal.web;

import com.myschool.api.StudentFeesApi;
import com.myschool.api.model.FamilyFees;
import com.myschool.api.model.StudentFeeEffect;
import com.myschool.api.model.StudentFeeEffectRequest;
import com.myschool.api.model.StudentFees;
import com.myschool.api.model.StudentFirstMonthRequest;
import com.myschool.finance.internal.service.StudentFeesService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Fees of a student, in the establishment that charged them, and of a family (F-104, ADR-0014, ADR-0017). */
@RestController
@RequiredArgsConstructor
class StudentFeesController implements StudentFeesApi {

    private final StudentFeesService service;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<StudentFees> getStudentFees(UUID establishmentId, UUID academicYearId, UUID studentId) {
        return ResponseEntity.ok(service.get(establishmentId, academicYearId, studentId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentFeeEffect> previewStudentFeeEffect(
            UUID establishmentId, UUID academicYearId, UUID studentId, StudentFeeEffectRequest request) {
        return ResponseEntity.ok(service.effect(establishmentId, academicYearId, studentId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentFees> setFirstMonth(
            UUID establishmentId, UUID academicYearId, UUID studentId, StudentFirstMonthRequest request) {
        return ResponseEntity.ok(service.setFirstMonth(establishmentId, academicYearId, studentId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyFees> getFamilyFees(UUID familyId) {
        return ResponseEntity.ok(service.family(familyId));
    }
}
