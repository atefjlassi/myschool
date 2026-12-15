package com.myschool.identity.internal.invitation;

import com.myschool.identity.internal.domain.Invitation;

/**
 * Result of create/resend: the invitation, the link with the raw token (returned once, never logged)
 * and whether the email was handed to the provider.
 */
public record InvitationIssue(Invitation invitation, String invitationUrl, boolean emailSent) {

    @Override
    public String toString() {
        return "InvitationIssue[id=" + invitation.getId() + ", emailSent=" + emailSent + "]";
    }
}
