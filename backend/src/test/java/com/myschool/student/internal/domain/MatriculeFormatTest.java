package com.myschool.student.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.student.internal.domain.MatriculeSequencer.Settings;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** F-102 AC-25..AC-27 / design 5.4: formatting and format rules of matricules. */
class MatriculeFormatTest {

    // AC-25: default no prefix, width 5
    @Test
    void format_defaults_zeroPaddedFiveDigits() {
        assertThat(new Settings("", 5, 1).format(1)).isEqualTo("00001");
        assertThat(new Settings("", 5, 1).format(42)).isEqualTo("00042");
    }

    // AC-27 + Gate 1b: prefix, and width is a minimum (never truncated)
    @Test
    void format_prefixAndWidthMinimum() {
        assertThat(new Settings("OL-", 4, 1).format(7)).isEqualTo("OL-0007");
        assertThat(new Settings("", 4, 1).format(12345)).isEqualTo("12345");
        assertThat(new Settings("26", 8, 1).format(3)).isEqualTo("2600000003");
    }

    // AC-26
    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"00001", "OL-0001", "2026/15", "a", "ABCDEFGHIJ0123456789"})
    void isValidFormat_valid_true(String matricule) {
        assertThat(MatriculeSequencer.isValidFormat(matricule)).isTrue();
    }

    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"", " 0001", "OL 0001", "ABCDEFGHIJ01234567890", "é001", "00_1"})
    void isValidFormat_invalid_false(String matricule) {
        assertThat(MatriculeSequencer.isValidFormat(matricule)).isFalse();
    }

    // AC-26: uniqueness is case-insensitive (registry key)
    @Test
    void key_upperCase() {
        assertThat(MatriculeSequencer.key("ol-0001")).isEqualTo("OL-0001");
    }

    // AC-27: prefix 0-6 characters [A-Z0-9-]
    @Test
    void prefixFormat_rules() {
        assertThat(MatriculeSequencer.PREFIX_FORMAT.matcher("").matches()).isTrue();
        assertThat(MatriculeSequencer.PREFIX_FORMAT.matcher("OL-26").matches()).isTrue();
        assertThat(MatriculeSequencer.PREFIX_FORMAT.matcher("ol-").matches()).isFalse();
        assertThat(MatriculeSequencer.PREFIX_FORMAT.matcher("ABCDEFG").matches())
                .isFalse();
    }
}
