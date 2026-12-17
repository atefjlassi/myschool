package com.myschool.shared.web;

import java.util.Set;

/**
 * Machine-readable error codes returned in the {@code code} property of every RFC 9457 problem
 * (contract: {@code docs/api/openapi.yaml}). The frontend translates them; the API never returns
 * FR/AR text.
 */
public final class ProblemCodes {

    public static final String AUTH_UNAUTHENTICATED = "auth.unauthenticated";
    public static final String AUTH_FORBIDDEN = "auth.forbidden";
    public static final String TENANT_MISSING = "tenant.missing";
    public static final String TENANT_FORBIDDEN = "tenant.forbidden";
    public static final String REQUEST_INVALID = "request.invalid";
    public static final String REQUEST_MALFORMED = "request.malformed";
    public static final String IDENTITY_PROVIDER_UNAVAILABLE = "identity.providerUnavailable";
    public static final String SERVER_ERROR = "server.error";
    public static final String RESOURCE_CONFLICT = "resource.conflict";
    public static final String REQUEST_RATE_LIMITED = "request.rateLimited";

    // F-004 organizations
    public static final String ORGANIZATION_NOT_FOUND = "organization.notFound";
    public static final String ORGANIZATION_INVALID_TRANSITION = "organization.invalidTransition";
    public static final String ORGANIZATION_SLUG_TAKEN = "organization.slugTaken";
    public static final String ORGANIZATION_SLUG_LOCKED = "organization.slugLocked";
    public static final String ORGANIZATION_READ_ONLY = "organization.readOnly";
    public static final String ORGANIZATION_SUSPENDED = "organization.suspended";
    public static final String ORGANIZATION_ARCHIVED = "organization.archived";

    // F-004 invitations
    public static final String INVITATION_NOT_FOUND = "invitation.notFound";
    public static final String INVITATION_EXPIRED = "invitation.expired";
    public static final String INVITATION_ALREADY_USED = "invitation.alreadyUsed";
    public static final String INVITATION_REVOKED = "invitation.revoked";
    public static final String INVITATION_ORGANIZATION_UNAVAILABLE = "invitation.organizationUnavailable";
    public static final String INVITATION_ALREADY_PENDING = "invitation.alreadyPending";
    public static final String INVITATION_NOT_PENDING = "invitation.notPending";
    public static final String INVITATION_EMAIL_MISMATCH = "invitation.emailMismatch";

    // F-006 / ADR-0013: the account is bound to another organization (staff/family rule)
    public static final String INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION = "invitation.accountInOtherOrganization";

    /**
     * Non-403 codes audited with outcome {@code denied} rather than {@code error} (F-006 design 5.4): a
     * business rule refused the action, nothing failed.
     */
    public static final Set<String> DENIED_CODES = Set.of(INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION);

    /** Audit-only code (never an HTTP response): the invitation email could not be handed to the provider. */
    public static final String MAIL_DELIVERY_FAILED = "mail.deliveryFailed";

    /** Field-level validation codes ({@code errors[].code}). */
    public static final String VALIDATION_REQUIRED = "validation.required";

    public static final String VALIDATION_INVALID = "validation.invalid";
    public static final String VALIDATION_TOO_LONG = "validation.tooLong";
    public static final String VALIDATION_FORMAT = "validation.format";

    private ProblemCodes() {}
}
