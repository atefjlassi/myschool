package com.myschool.academic.internal.service;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code myschool.academic.*} (F-101 design 6.2, Gate 2 Q6).
 *
 * @param termsPerYear number of terms of every academic year, platform-wide (3 trimesters; the
 *     database allows 1 to 6)
 */
@ConfigurationProperties("myschool.academic")
public record AcademicProperties(Integer termsPerYear) {

    public AcademicProperties {
        if (termsPerYear == null) {
            termsPerYear = 3;
        }
        if (termsPerYear < 1 || termsPerYear > 6) {
            throw new IllegalArgumentException("myschool.academic.terms-per-year must be between 1 and 6");
        }
    }
}
