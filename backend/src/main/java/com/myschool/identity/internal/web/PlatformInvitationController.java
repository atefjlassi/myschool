package com.myschool.identity.internal.web;

import com.myschool.api.PlatformInvitationsApi;
import com.myschool.api.model.InvitationCreateRequest;
import com.myschool.api.model.InvitationIssued;
import com.myschool.api.model.InvitationPage;
import com.myschool.api.model.InvitationSummary;
import com.myschool.identity.internal.domain.Role;
import com.myschool.identity.internal.invitation.PlatformInvitationService;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/platform/organizations/{organizationId}/invitations/**} (F-004 AC-2, AC-6): served by
 * identity (invitations become memberships); the path prefix is a security class, not a module
 * boundary (design 1). {@code PLATFORM_ADMIN} only.
 */
@RestController
@RequiredArgsConstructor
class PlatformInvitationController implements PlatformInvitationsApi {

    private final PlatformInvitationService invitationService;
    private final Clock clock;

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<InvitationIssued> createInvitation(UUID organizationId, InvitationCreateRequest request) {
        var issue = invitationService.create(
                organizationId,
                request.getEmail(),
                request.getLanguage().getValue(),
                Role.valueOf(request.getRole().getValue()));
        return ResponseEntity.status(HttpStatus.CREATED).body(InvitationWebMapper.toIssued(issue, now()));
    }

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<InvitationPage> listOrganizationInvitations(UUID organizationId, Integer page, Integer size) {
        return ResponseEntity.ok(InvitationWebMapper.toPage(invitationService.list(organizationId, page, size), now()));
    }

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<InvitationIssued> resendInvitation(UUID organizationId, UUID invitationId) {
        return ResponseEntity.ok(
                InvitationWebMapper.toIssued(invitationService.resend(organizationId, invitationId), now()));
    }

    @Override
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<InvitationSummary> revokeInvitation(UUID organizationId, UUID invitationId) {
        return ResponseEntity.ok(
                InvitationWebMapper.toSummary(invitationService.revoke(organizationId, invitationId), now()));
    }

    private Instant now() {
        return Instant.now(clock);
    }
}
