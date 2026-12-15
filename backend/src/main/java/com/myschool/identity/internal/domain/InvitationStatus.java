package com.myschool.identity.internal.domain;

/** Stored invitation status; {@code EXPIRED} is derived ({@code PENDING} and past {@code expiresAt}). */
public enum InvitationStatus {
    PENDING,
    ACCEPTED,
    REVOKED
}
