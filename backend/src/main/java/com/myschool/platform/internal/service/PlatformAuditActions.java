package com.myschool.platform.internal.service;

/** Audit action codes owned by platform (F-004 design 3, F-101 design 9). */
final class PlatformAuditActions {

    static final String ORGANIZATION_CREATED = "organization.created";
    static final String ORGANIZATION_UPDATED = "organization.updated";
    static final String ORGANIZATION_STATUS_CHANGED = "organization.statusChanged";
    static final String TARGET_ORGANIZATION = "ORGANIZATION";

    // F-101
    static final String ESTABLISHMENT_CREATED = "establishment.created";
    static final String ESTABLISHMENT_UPDATED = "establishment.updated";
    static final String ESTABLISHMENT_DELETED = "establishment.deleted";
    static final String TARGET_ESTABLISHMENT = "ESTABLISHMENT";
    static final String SETUP_COMPLETED = "setup.completed";

    private PlatformAuditActions() {}
}
