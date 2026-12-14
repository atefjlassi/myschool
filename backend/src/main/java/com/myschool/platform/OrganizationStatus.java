package com.myschool.platform;

/** Lifecycle of an organization (tenant). Only stored in F-002; enforced from F-004. */
public enum OrganizationStatus {
    TRIAL,
    ACTIVE,
    SUSPENDED,
    ARCHIVED
}
