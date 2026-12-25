package com.myschool.student;

import java.util.UUID;

/** An enrollment that has not ended (F-105 AC-10): which plan the fees of the student depend on. */
public record RunningEnrollment(UUID studentId, UUID establishmentId, UUID academicYearId) {}
