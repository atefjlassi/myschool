package com.myschool.shared.text;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Used by names of subjects (F-201 AC-5); the rules for persons are tested in {@code NameNormalizerTest}. */
class TextFoldingTest {

    @Test
    void fold_french_ignoresCapitalsAccentsHyphensAndSpaces() {
        assertThat(TextFolding.fold("  ÉDUCATION   Théâtrale ")).isEqualTo("education theatrale");
        assertThat(TextFolding.fold("Sciences-physiques")).isEqualTo(TextFolding.fold("sciences physiques"));
    }

    @Test
    void fold_arabic_ignoresLetterVariantsAndMarks() {
        assertThat(TextFolding.fold("الإعلاميّة")).isEqualTo(TextFolding.fold("الاعلامية"));
        assertThat(TextFolding.fold("الموسيقى")).isEqualTo(TextFolding.fold("الموسيقي"));
    }

    @Test
    void clean_blankOrInvisible_null() {
        assertThat(TextFolding.clean(" \u200F ")).isNull();
        assertThat(TextFolding.clean("  Robotique \u200E 2 ")).isEqualTo("Robotique 2");
        assertThat(TextFolding.clean(null)).isNull();
    }
}
