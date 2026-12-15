package com.myschool.identity.internal.web;

import com.myschool.api.InvitationsApi;
import com.myschool.api.model.InvitationAcceptance;
import com.myschool.api.model.InvitationPreview;
import com.myschool.identity.internal.invitation.PublicInvitationService;
import com.myschool.identity.internal.security.CurrentUserAuthentication;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/invitations/{token}/**} (F-004 AC-3..AC-5): preview and account setup are PUBLIC,
 * accept is AUTHENTICATED (tenant-optional). The token is a secret: never logged (problems use a
 * masked {@code instance}).
 */
@RestController
@RequiredArgsConstructor
class InvitationController implements InvitationsApi {

    private final PublicInvitationService invitationService;

    @Override
    @PreAuthorize("permitAll()")
    public ResponseEntity<InvitationPreview> getInvitationPreview(String token) {
        return ResponseEntity.ok(InvitationWebMapper.toPreview(invitationService.preview(token)));
    }

    @Override
    @PreAuthorize("permitAll()")
    public ResponseEntity<Void> requestInvitationAccount(String token) {
        invitationService.requestAccount(token);
        return ResponseEntity.accepted().build();
    }

    @Override
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<InvitationAcceptance> acceptInvitation(String token) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!(authentication instanceof CurrentUserAuthentication current)) {
            throw new AuthenticationCredentialsNotFoundException("No resolved current user");
        }
        Jwt jwt = current.getCredentials();
        var user = new PublicInvitationService.AcceptingUser(
                current.getPrincipal().userId(),
                jwt.getClaimAsString("email"),
                Boolean.TRUE.equals(jwt.getClaimAsBoolean("email_verified")));
        return ResponseEntity.ok(InvitationWebMapper.toAcceptance(invitationService.accept(token, user)));
    }
}
