package com.myschool.platform.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** F-004 AC-1 / design 2.2: slug generation and collision suffixes. */
class SlugGeneratorTest {

    // AC-1
    @Test
    void base_frenchNameWithAccents_lowercaseAsciiHyphenated() {
        assertThat(SlugGenerator.base("École Les Oliviers")).isEqualTo("ecole-les-oliviers");
        assertThat(SlugGenerator.base("  Lycée  Ibn-Khaldoun (Sfax) ")).isEqualTo("lycee-ibn-khaldoun-sfax");
        assertThat(SlugGenerator.base("Çà & là — 2ème")).isEqualTo("ca-la-2eme");
    }

    // AC-1: Arabic-only names give "org"
    @Test
    void base_arabicOnly_org() {
        assertThat(SlugGenerator.base("مدرسة الأمل")).isEqualTo("org");
        assertThat(SlugGenerator.base("")).isEqualTo("org");
    }

    // AC-1: the column check needs 3+ chars
    @Test
    void base_tooShort_prefixedWithOrg() {
        assertThat(SlugGenerator.base("A")).isEqualTo("org-a");
        assertThat(SlugGenerator.isValid(SlugGenerator.base("A"))).isTrue();
    }

    // AC-1: max 60 chars, no trailing hyphen after the cut
    @Test
    void base_longName_cutAt60WithoutTrailingHyphen() {
        String slug = SlugGenerator.base("Ecole " + "abcdefghij ".repeat(10));

        assertThat(slug).hasSizeLessThanOrEqualTo(60).doesNotEndWith("-");
        assertThat(SlugGenerator.isValid(slug)).isTrue();
        assertThat(SlugGenerator.isValid(slug + "-6")).isTrue();
    }

    // AC-1: collisions get -2 .. -6, then nothing (409 organization.slugTaken)
    @Test
    void firstFree_collisions_suffixedThenExhausted() {
        assertThat(SlugGenerator.firstFree("abc", List.of())).contains("abc");
        assertThat(SlugGenerator.firstFree("abc", List.of("abc"))).contains("abc-2");
        assertThat(SlugGenerator.firstFree("abc", List.of("abc", "abc-2", "abc-4")))
                .contains("abc-3");
        assertThat(SlugGenerator.firstFree("abc", List.of("abc", "abc-2", "abc-3", "abc-4", "abc-5", "abc-6")))
                .isEmpty();
    }

    @Test
    void isValid_patterns_matchesColumnCheck() {
        assertThat(SlugGenerator.isValid("les-oliviers")).isTrue();
        assertThat(SlugGenerator.isValid("-abc")).isFalse();
        assertThat(SlugGenerator.isValid("Abc")).isFalse();
        assertThat(SlugGenerator.isValid("ab")).isFalse();
    }
}
