package com.myschool.platform;

import java.util.EnumSet;
import java.util.Set;

/**
 * Lifecycle of an organization (tenant) and its state machine (F-004 AC-7): {@code TRIAL→ACTIVE},
 * {@code TRIAL→SUSPENDED}, {@code ACTIVE→SUSPENDED}, {@code SUSPENDED→ACTIVE}, {@code
 * SUSPENDED→ARCHIVED}, {@code ARCHIVED→SUSPENDED} (IMP-001: back with its data, then checked before it is
 * activated). Anything else, including the same status, is invalid. Also used to expose
 * {@code allowedTransitions}, so the UI never duplicates the table.
 */
public enum OrganizationStatus {
    TRIAL,
    ACTIVE,
    SUSPENDED,
    ARCHIVED;

    public boolean canTransitionTo(OrganizationStatus target) {
        return allowedTransitions().contains(target);
    }

    public Set<OrganizationStatus> allowedTransitions() {
        return switch (this) {
            case TRIAL -> EnumSet.of(ACTIVE, SUSPENDED);
            case ACTIVE -> EnumSet.of(SUSPENDED);
            case SUSPENDED -> EnumSet.of(ACTIVE, ARCHIVED);
            case ARCHIVED -> EnumSet.of(SUSPENDED);
        };
    }

    /** Tenant users may work in the organization (invitations may be created and accepted). */
    public boolean isOpen() {
        return this == TRIAL || this == ACTIVE;
    }
}
