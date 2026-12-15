package com.myschool.platform;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Read model of an organization exposed to other modules. */
public record OrganizationSummary(
        UUID id, String legalNameFr, @Nullable String legalNameAr, OrganizationStatus status) {}
