package com.myschool.student.internal.service;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code myschool.student.*} (F-102 design 6.3).
 *
 * @param birthDateMaxAgeYears oldest accepted birth date, in years before today (AC-7, default 30,
 *     [VERIFY] with a school)
 * @param lookupRateLimitPerMinute phone lookups per user and minute (design 6.4, default 60)
 */
@ConfigurationProperties("myschool.student")
public record StudentProperties(Integer birthDateMaxAgeYears, Integer lookupRateLimitPerMinute) {

    public StudentProperties {
        if (birthDateMaxAgeYears == null) {
            birthDateMaxAgeYears = 30;
        }
        if (lookupRateLimitPerMinute == null) {
            lookupRateLimitPerMinute = 60;
        }
        if (birthDateMaxAgeYears < 1 || lookupRateLimitPerMinute < 1) {
            throw new IllegalArgumentException("Invalid myschool.student properties");
        }
    }
}
