package com.myschool.student;

import org.jspecify.annotations.Nullable;

/**
 * Names of a student or guardian in both scripts (F-102 AC-5, non-negotiable 4). Each script is complete
 * (last and first name) or absent; at least one is complete. Personal data: never logged.
 */
public record PersonNames(
        @Nullable String lastNameFr,
        @Nullable String firstNameFr,
        @Nullable String lastNameAr,
        @Nullable String firstNameAr) {

    /** True when both French names are present. */
    public boolean hasFrench() {
        return lastNameFr != null && firstNameFr != null;
    }

    /** True when both Arabic names are present. */
    public boolean hasArabic() {
        return lastNameAr != null && firstNameAr != null;
    }

    @Override
    public String toString() {
        return "PersonNames[redacted]";
    }
}
