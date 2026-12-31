package com.myschool.student;

import org.jspecify.annotations.Nullable;

/**
 * All that a teacher may know of a pupil of their class (F-111, ADR-0029 §4). Another field needs an approved spec:
 * no id, birth date, phone, family or amount. Personal data: never logged.
 */
public record ClassPupil(
        PersonNames names, String matricule, @Nullable Gender gender) {

    @Override
    public String toString() {
        return "ClassPupil[redacted]";
    }
}
