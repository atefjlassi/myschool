package com.myschool.identity.internal.invitation;

/** Audit action codes owned by identity for invitations (F-004 design 3). */
final class InvitationAuditActions {

    static final String SENT = "invitation.sent";
    static final String RESENT = "invitation.resent";
    static final String REVOKED = "invitation.revoked";
    static final String EMAIL_FAILED = "invitation.emailFailed";
    static final String ACCOUNT_REQUESTED = "invitation.accountRequested";
    static final String ACCEPTED = "invitation.accepted";
    static final String TARGET_INVITATION = "INVITATION";

    private InvitationAuditActions() {}
}
