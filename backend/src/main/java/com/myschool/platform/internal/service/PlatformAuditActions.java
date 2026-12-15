package com.myschool.platform.internal.service;

/** Audit action codes owned by platform (F-004 design 3). */
final class PlatformAuditActions {

    static final String ORGANIZATION_CREATED = "organization.created";
    static final String ORGANIZATION_UPDATED = "organization.updated";
    static final String ORGANIZATION_STATUS_CHANGED = "organization.statusChanged";
    static final String TARGET_ORGANIZATION = "ORGANIZATION";

    private PlatformAuditActions() {}
}
