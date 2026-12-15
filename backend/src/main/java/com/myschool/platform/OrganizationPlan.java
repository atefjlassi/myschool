package com.myschool.platform;

import java.time.LocalDate;

/**
 * What the organization bought (informational + soft limit in R1, never blocks).
 *
 * @param expiresOn last day of validity ({@code Africa/Tunis} calendar date)
 */
public record OrganizationPlan(int maxStudents, LocalDate expiresOn) {}
