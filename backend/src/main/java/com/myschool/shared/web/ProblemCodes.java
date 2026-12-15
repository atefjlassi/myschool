package com.myschool.shared.web;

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

    /** Field-level validation codes ({@code errors[].code}). */
    public static final String VALIDATION_REQUIRED = "validation.required";

    public static final String VALIDATION_INVALID = "validation.invalid";

    private ProblemCodes() {}
}
