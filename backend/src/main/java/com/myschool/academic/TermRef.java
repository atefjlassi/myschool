package com.myschool.academic;

import java.time.LocalDate;

/** Public view of a term (trimestre). */
public record TermRef(int ordinal, LocalDate startDate, LocalDate endDate) {}
