package com.myschool.identity.internal.web;

import com.myschool.api.StaffApi;
import com.myschool.api.model.Staff;
import com.myschool.api.model.StaffAccessChangeRequest;
import com.myschool.api.model.StaffAccessRemoveRequest;
import com.myschool.api.model.StaffAccessRequest;
import com.myschool.api.model.StaffHistoryPage;
import com.myschool.api.model.StaffInvitation;
import com.myschool.api.model.StaffInvitationIssued;
import com.myschool.api.model.StaffInvitationRequest;
import com.myschool.api.model.StaffMember;
import com.myschool.api.model.StaffRole;
import com.myschool.identity.internal.invitation.StaffInvitationService;
import com.myschool.identity.internal.staff.StaffAccessService;
import com.myschool.identity.internal.staff.StaffReadService;
import com.myschool.shared.security.Role;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * Staff accounts of the active organization (F-107). The role gate is here; which people, roles and schools is {@code
 * StaffAccessRules}, asked by the services.
 */
@RestController
@RequiredArgsConstructor
class StaffController implements StaffApi {

    private final StaffReadService readService;
    private final StaffAccessService accessService;
    private final StaffInvitationService invitationService;

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<Staff> getStaff() {
        return ResponseEntity.ok(readService.staff());
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffMember> getStaffMember(UUID userId) {
        return ResponseEntity.ok(readService.member(userId));
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<StaffHistoryPage> listStaffHistory(UUID userId, Integer page, Integer size) {
        return ResponseEntity.ok(readService.history(userId, page, size));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffMember> addStaffAccess(UUID userId, StaffAccessRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(accessService.add(userId, role(request.getRole()), request.getEstablishmentId()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffMember> changeStaffAccess(UUID userId, UUID accessId, StaffAccessChangeRequest request) {
        return ResponseEntity.ok(accessService.change(
                userId, accessId, request.getVersion(), role(request.getRole()), request.getEstablishmentId()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffMember> removeStaffAccess(UUID userId, UUID accessId, StaffAccessRemoveRequest request) {
        return ResponseEntity.ok(accessService.remove(userId, accessId, request.getVersion()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffMember> stopStaffMember(UUID userId) {
        return ResponseEntity.ok(accessService.stop(userId));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffInvitationIssued> createStaffInvitation(StaffInvitationRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(invitationService.invite(
                        request.getEmail(),
                        role(request.getRole()),
                        request.getEstablishmentId(),
                        request.getLanguage().getValue()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffInvitationIssued> resendStaffInvitation(UUID invitationId) {
        return ResponseEntity.ok(invitationService.resend(invitationId));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER','DIRECTOR')")
    public ResponseEntity<StaffInvitation> revokeStaffInvitation(UUID invitationId) {
        return ResponseEntity.ok(invitationService.revoke(invitationId));
    }

    private static Role role(StaffRole role) {
        return Role.valueOf(role.getValue());
    }
}
