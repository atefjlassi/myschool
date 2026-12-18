package com.myschool.academic.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** F-101 AC-7 / design 6.4: class name normalisation and field codes. */
class SchoolClassNamesTest {

    // AC-7: trimmed, inner whitespace collapsed
    @Test
    void normalise_spaces_trimmedAndCollapsed() {
        assertThat(SchoolClassService.normalise("  7B   1 ")).isEqualTo("7B 1");
        assertThat(SchoolClassService.normalise(null)).isNull();
    }

    // AC-7: duplicates are case-insensitive
    @Test
    void key_caseVariants_equal() {
        assertThat(SchoolClassService.key("4m2")).isEqualTo(SchoolClassService.key("4M2"));
    }

    // Design 6.4: 1..30 letters, digits, space . _ / -
    @Test
    void nameError_rules_codes() {
        assertThat(SchoolClassService.nameError("7B1")).isNull();
        assertThat(SchoolClassService.nameError("السابعة أ")).isNull();
        assertThat(SchoolClassService.nameError("4ème M/2")).isNull();
        assertThat(SchoolClassService.nameError("")).isEqualTo("validation.required");
        assertThat(SchoolClassService.nameError(null)).isEqualTo("validation.required");
        assertThat(SchoolClassService.nameError("x".repeat(31))).isEqualTo("validation.tooLong");
        assertThat(SchoolClassService.nameError("7B<1>")).isEqualTo("validation.format");
    }
}
