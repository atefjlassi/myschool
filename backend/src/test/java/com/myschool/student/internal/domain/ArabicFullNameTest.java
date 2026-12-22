package com.myschool.student.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** F-109 AC-4, AC-5: first name, father, family name in one cell. Invented names. */
class ArabicFullNameTest {

    @ParameterizedTest
    @CsvSource({
        // three parts: certain
        "ياسين محمد الزواري, ياسين, محمد, الزواري, false",
        "'  لينا   سامي الشعري ', لينا, سامي, الشعري, false",
        // a particle stays with the next word
        "آمنة محمد بن صالح, آمنة, محمد, بن صالح, false",
        "عبد الرحمان كمال الماجري, عبد الرحمان, كمال, الماجري, false",
        "ريم عبد الله السعيدي, ريم, عبد الله, السعيدي, false",
        "عبد الله عبد السلام بن عمر, عبد الله, عبد السلام, بن عمر, false",
        // four parts: a known compound first name, else a father with two names
        "محمد أمين علي العياري, محمد أمين, علي, العياري, true",
        "نور الهدى سامي الشعري, نور الهدى, سامي, الشعري, true",
        "سارة كمال الدين حداد, سارة, كمال الدين, حداد, true",
        // two parts: no father
        "فرح السعيدي, فرح, , السعيدي, true",
        "أحمد بن سالم, أحمد, , بن سالم, true",
    })
    void split(String raw, String first, String father, String last, boolean uncertain) {
        assertThat(ArabicFullName.split(raw)).isEqualTo(new ArabicFullName(first, father, last, uncertain));
    }

    @ParameterizedTest
    @ValueSource(strings = {"سبتمبر", "rest a payer", "140", "المجموع 140", " ", "Ben Salah ياسين"})
    void split_notAName_null(String raw) {
        assertThat(ArabicFullName.split(raw)).isNull();
    }

    @Test
    void toString_hidesTheName() {
        assertThat(ArabicFullName.split("ياسين محمد الزواري").toString()).doesNotContain("ياسين");
    }
}
