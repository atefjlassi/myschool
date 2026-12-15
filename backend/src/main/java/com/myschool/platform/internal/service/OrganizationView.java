package com.myschool.platform.internal.service;

import com.myschool.platform.internal.domain.Organization;

/** An organization with its current active student count (AC-10). */
public record OrganizationView(Organization organization, int activeStudents) {}
