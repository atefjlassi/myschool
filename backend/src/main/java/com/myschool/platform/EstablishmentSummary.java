package com.myschool.platform;

import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Public view of an establishment (no contact or director data). */
public record EstablishmentSummary(
        UUID id, String nameFr, @Nullable String nameAr, List<Cycle> cycles) {}
