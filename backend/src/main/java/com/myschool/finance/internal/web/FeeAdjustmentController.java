package com.myschool.finance.internal.web;

import com.myschool.api.FeeAdjustmentsApi;
import com.myschool.api.model.FamilyFees;
import com.myschool.api.model.IndividualDiscountRequest;
import com.myschool.api.model.Installment;
import com.myschool.api.model.InstallmentCorrectionRequest;
import com.myschool.api.model.StaffMarkRequest;
import com.myschool.api.model.StudentDiscount;
import com.myschool.api.model.StudentDiscountEndRequest;
import com.myschool.api.model.StudentDiscountList;
import com.myschool.finance.internal.service.FeeAdjustmentService;
import com.myschool.finance.internal.service.StudentFeesService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Individual discounts, staff mark, corrected amounts (F-104 AC-27, AC-28, AC-40). */
@RestController
@RequiredArgsConstructor
class FeeAdjustmentController implements FeeAdjustmentsApi {

    private final FeeAdjustmentService service;
    private final StudentFeesService fees;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Installment> correctInstallment(
            UUID establishmentId, UUID installmentId, InstallmentCorrectionRequest request) {
        return ResponseEntity.ok(service.correct(establishmentId, installmentId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDiscount> endStudentDiscount(
            UUID establishmentId, UUID studentDiscountId, StudentDiscountEndRequest request) {
        return ResponseEntity.ok(service.end(establishmentId, studentDiscountId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDiscountList> giveIndividualDiscounts(
            UUID familyId, IndividualDiscountRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.give(familyId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<FamilyFees> markStaffFamily(UUID familyId, StaffMarkRequest request) {
        service.mark(familyId, request);
        return ResponseEntity.ok(fees.family(familyId));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<FamilyFees> unmarkStaffFamily(UUID familyId, Long version) {
        service.unmark(familyId, version);
        return ResponseEntity.ok(fees.family(familyId));
    }
}
