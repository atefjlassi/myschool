package com.myschool.student.internal.web;

import com.myschool.api.FamiliesApi;
import com.myschool.api.model.FamilyDetail;
import com.myschool.api.model.FamilyListFilter;
import com.myschool.api.model.FamilyLookupRequest;
import com.myschool.api.model.FamilyLookupResult;
import com.myschool.api.model.FamilyPage;
import com.myschool.api.model.FamilyRegistrationRequest;
import com.myschool.api.model.FamilyUpdateRequest;
import com.myschool.api.model.Guardian;
import com.myschool.api.model.GuardianCreateRequest;
import com.myschool.api.model.GuardianUpdateRequest;
import com.myschool.api.model.HistoryEventPage;
import com.myschool.api.model.PrimaryGuardianRequest;
import com.myschool.api.model.StudentCreated;
import com.myschool.api.model.StudentInFamilyRequest;
import com.myschool.shared.web.PresentFieldsAdvice;
import com.myschool.student.internal.service.FamilyService;
import com.myschool.student.internal.service.HistoryService;
import com.myschool.student.internal.service.RegistrationService;
import com.myschool.student.internal.service.StudentSearchService;
import java.net.URI;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/families/**} and {@code /api/v1/family-lookups} (F-102 design 9.1). Record-scoped (ADR-0014
 * §1b, derived family scope); {@code @PreAuthorize} is the role gate ({@code x-roles}).
 */
@RestController
@RequiredArgsConstructor
class FamilyController implements FamiliesApi {

    private final FamilyService familyService;
    private final RegistrationService registrationService;
    private final StudentSearchService searchService;
    private final HistoryService historyService;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyPage> listFamilies(
            String q, FamilyListFilter filter, UUID establishment, Integer page, Integer size, String sort) {
        return ResponseEntity.ok(searchService.listFamilies(
                q,
                filter,
                establishment,
                page == null ? 0 : page,
                size == null ? StudentController.DEFAULT_PAGE_SIZE : size,
                sort));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentCreated> registerFamily(FamilyRegistrationRequest request) {
        return created(registrationService.register(request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<FamilyLookupResult> lookupFamilyByPhone(FamilyLookupRequest request) {
        return ResponseEntity.ok(familyService.lookup(request.getPhone()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyDetail> getFamily(UUID familyId) {
        return ResponseEntity.ok(familyService.get(familyId));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<FamilyDetail> updateFamily(UUID familyId, FamilyUpdateRequest request) {
        return ResponseEntity.ok(familyService.update(familyId, request, PresentFieldsAdvice.present()));
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<Void> deleteFamily(UUID familyId, Long version) {
        familyService.delete(familyId, version);
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentCreated> addStudentToFamily(UUID familyId, StudentInFamilyRequest request) {
        return created(registrationService.addSibling(familyId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<FamilyDetail> setPrimaryGuardian(UUID familyId, PrimaryGuardianRequest request) {
        return ResponseEntity.ok(familyService.setPrimaryGuardian(familyId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Guardian> addGuardian(UUID familyId, GuardianCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(familyService.addGuardian(familyId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Guardian> updateGuardian(UUID familyId, UUID guardianId, GuardianUpdateRequest request) {
        return ResponseEntity.ok(
                familyService.updateGuardian(familyId, guardianId, request, PresentFieldsAdvice.present()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Void> removeGuardian(UUID familyId, UUID guardianId, Long version) {
        familyService.removeGuardian(familyId, guardianId, version);
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<HistoryEventPage> listFamilyHistory(UUID familyId, Integer page, Integer size) {
        return ResponseEntity.ok(historyService.forFamily(
                familyId, page == null ? 0 : page, size == null ? StudentController.DEFAULT_HISTORY_SIZE : size));
    }

    private static ResponseEntity<StudentCreated> created(StudentCreated created) {
        return ResponseEntity.created(URI.create("/api/v1/students/" + created.getStudentId()))
                .body(created);
    }
}
