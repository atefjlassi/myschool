package com.myschool.platform;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** What is printed on top of an official document of an establishment (F-105 AC-44, later the bulletins). */
public record DocumentHeader(
        UUID establishmentId,
        String nameFr,
        @Nullable String nameAr,
        @Nullable String addressFr,
        @Nullable String addressAr,
        @Nullable String phone,
        UUID organizationId,
        String legalNameFr,
        @Nullable String legalNameAr,
        @Nullable String taxId) {}
