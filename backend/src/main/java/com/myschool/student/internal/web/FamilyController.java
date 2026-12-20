package com.myschool.student.internal.web;

import com.myschool.api.FamiliesApi;
import com.myschool.api.model.FamilyDetail;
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
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/families/**} and {@code /api/v1/family-lookups} (F-102 design 9.1). Record-scoped (ADR-0014
 * §1b, derived family scope); {@code @PreAuthorize} is the role gate ({@code x-roles}).
 *
 * <p><b>Checkpoint A stub</b>: every operation answers {@code 501} after its role gate; checkpoint B
 * implements them.
 */
@RestController
@RequiredArgsConstructor
class FamilyController implements FamiliesApi {

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyPage> listFamilies(String q, Integer page, Integer size, String sort) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentCreated> registerFamily(FamilyRegistrationRequest familyRegistrationRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<FamilyLookupResult> lookupFamilyByPhone(FamilyLookupRequest familyLookupRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<FamilyDetail> getFamily(UUID familyId) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<FamilyDetail> updateFamily(UUID familyId, FamilyUpdateRequest familyUpdateRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<Void> deleteFamily(UUID familyId, Long version) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentCreated> addStudentToFamily(
            UUID familyId, StudentInFamilyRequest studentInFamilyRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<FamilyDetail> setPrimaryGuardian(
            UUID familyId, PrimaryGuardianRequest primaryGuardianRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Guardian> addGuardian(UUID familyId, GuardianCreateRequest guardianCreateRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Guardian> updateGuardian(
            UUID familyId, UUID guardianId, GuardianUpdateRequest guardianUpdateRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Void> removeGuardian(UUID familyId, UUID guardianId, Long version) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<HistoryEventPage> listFamilyHistory(UUID familyId, Integer page, Integer size) {
        throw NotImplementedYet.problem();
    }
}
