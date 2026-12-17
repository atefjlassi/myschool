package com.myschool.finance;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Public view of a school service. */
public record SchoolServiceRef(
        UUID id,
        UUID establishmentId,
        SchoolServiceType type,
        String nameFr,
        @Nullable String nameAr) {}
