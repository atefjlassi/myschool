package com.myschool.academic;

import java.time.LocalDate;
import java.util.UUID;

/** Public view of an academic year. */
public record AcademicYearRef(UUID id, UUID establishmentId, String label, LocalDate startDate, LocalDate endDate) {}
