package com.myschool.student.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.student.PersonNames;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * F-102 AC-5, AC-10, AC-18 / design 4.2-4.3: display cleaning, script checks, folding (FR and AR) and
 * derived keys. The Arabic folding rows are each marked [VERIFY]: an Arabic-speaking reviewer must confirm
 * them before merge (design 14.2).
 */
class NameNormalizerTest {

    // AC-5: French trimmed, spaces collapsed, capitalized after start, space, hyphen, apostrophe
    @ParameterizedTest(name = "[{0}]")
    @CsvSource(
            delimiter = '|',
            value = {
                "ben salah|Ben Salah",
                "  BEN   SALAH  |Ben Salah",
                "el-amri|El-Amri",
                "o'neil|O'Neil",
                "o’neil|O'Neil",
                "éloïse|Éloïse",
                "ben\u00A0salah|Ben Salah",
                "MOHAMED  ALI|Mohamed Ali"
            })
    void cleanFr_rawInput_trimmedCollapsedCapitalized(String raw, String expected) {
        assertThat(NameNormalizer.cleanFr(raw)).isEqualTo(expected);
    }

    // AC-5: Arabic trimmed, collapsed, otherwise kept as typed (hamza, ta marbuta unchanged); invisible
    // formatting characters removed
    @Test
    void cleanAr_rawInput_keptAsTypedAfterTrim() {
        assertThat(NameNormalizer.cleanAr("  بن   صالح ")).isEqualTo("بن صالح");
        assertThat(NameNormalizer.cleanAr("أمل")).isEqualTo("أمل");
        assertThat(NameNormalizer.cleanAr("نزيهة")).isEqualTo("نزيهة");
        assertThat(NameNormalizer.cleanAr("\u200Fمحمد\u200C")).isEqualTo("محمد");
    }

    @Test
    void clean_blank_null() {
        assertThat(NameNormalizer.cleanFr("   ")).isNull();
        assertThat(NameNormalizer.cleanAr("\u200B ")).isNull();
        assertThat(NameNormalizer.cleanFr(null)).isNull();
        assertThat(NameNormalizer.clean(new PersonNames(" a ", null, " ", "ب")))
                .isEqualTo(new PersonNames("A", null, null, "ب"));
    }

    // AC-5: French fields accept Latin letters (accents), apostrophe, hyphen, space
    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"Ben Salah", "Éloïse", "El-Amri", "O'Neil", "Çağla", "Zoë"})
    void isLatinName_latin_true(String value) {
        assertThat(NameNormalizer.isLatinName(value)).isTrue();
    }

    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"محمد", "Ben Salah2", "Ben_Salah", "Ali.", "-", "'", "Анна", "Ben محمد"})
    void isLatinName_otherScriptOrSymbols_false(String value) {
        assertThat(NameNormalizer.isLatinName(value)).isFalse();
    }

    // AC-5: Arabic fields accept Arabic letters (with diacritics, tatweel), hyphen, space
    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"بن صالح", "أمل", "مُحَمَّد", "عبد-الله", "محـمد", "آية"})
    void isArabicName_arabic_true(String value) {
        assertThat(NameNormalizer.isArabicName(value)).isTrue();
    }

    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"Mohamed", "محمد ١", "محمد٢", "محمد،", "محمد؟", "-", "محمد Ali"})
    void isArabicName_latinDigitsOrPunctuation_false(String value) {
        assertThat(NameNormalizer.isArabicName(value)).isFalse();
    }

    // AC-10 Latin folding: case, accents, ligatures, apostrophes, hyphens
    @ParameterizedTest(name = "[{0}]")
    @CsvSource(
            delimiter = '|',
            value = {
                "Éloïse|eloise",
                "BEN SALAH|ben salah",
                "El-Amri|el amri",
                "O'Neil|oneil",
                "Œdipe|oedipe",
                "Lætitia|laetitia",
                "Straße|strasse",
                "  Ben   Salah |ben salah"
            })
    void fold_latin_caseAccentsAndPunctuationIgnored(String input, String expected) {
        assertThat(NameNormalizer.fold(input)).isEqualTo(expected);
    }

    // AC-10 Arabic folding [VERIFY with an Arabic-speaking reviewer]: one row per rule of design 4.3
    @ParameterizedTest(name = "[VERIFY] {2}")
    @CsvSource(
            delimiter = '|',
            value = {
                "أمل|امل|hamza above alef -> alef",
                "إيناس|ايناس|hamza below alef -> alef",
                "آية|ايه|madda alef -> alef; final ta marbuta -> ha",
                "ٱلله|الله|alef wasla -> alef",
                "نزيهة|نزيهه|ta marbuta -> ha",
                "مصطفى|مصطفي|alef maqsura -> ya",
                "مؤمن|مومن|waw with hamza -> waw",
                "هانئ|هاني|ya with hamza -> ya",
                "مُحَمَّد|محمد|harakat removed",
                "محـــمد|محمد|tatweel removed",
                "علی|علي|Farsi yeh -> ya",
                "کریم|كريم|keheh -> kaf; Farsi yeh -> ya",
                "عبد-الله|عبد الله|hyphen -> space",
                "سماء|سماء|lone hamza kept",
                "الغربي|الغربي|article al kept",
                "بن صالح|بن صالح|ben kept"
            })
    void fold_arabic_variantsFolded(String input, String expected, String rule) {
        assertThat(NameNormalizer.fold(input)).as(rule).isEqualTo(expected);
    }

    // AC-18: search tokens are folded words
    @Test
    void searchTokens_query_foldedWords() {
        assertThat(NameNormalizer.searchTokens("  Ben-SALAH  أمل ")).containsExactly("ben", "salah", "امل");
        assertThat(NameNormalizer.searchTokens(" ' - ")).isEmpty();
        assertThat(NameNormalizer.searchTokens(null)).isEmpty();
    }

    // design 4.3: search_text = ' ' || folded FR then AR names || ' ' (word-prefix LIKE '% token%')
    @Test
    void searchText_names_spacePaddedFoldedFrThenAr() {
        PersonNames names = new PersonNames("Ben Salah", "Yassine", "بن صالح", "ياسين");

        assertThat(NameNormalizer.searchText(names)).isEqualTo(" ben salah yassine بن صالح ياسين ");
        assertThat(NameNormalizer.searchText(new PersonNames(null, null, "الزواري", "سلمى")))
                .isEqualTo(" الزواري سلمي ");
    }

    // AC-10: duplicate keys ignore spaces and hyphens (Ben Salah = Bensalah = Ben-Salah) and need both names
    @Test
    void nameKey_spacesAndHyphensIgnored() {
        assertThat(NameNormalizer.nameKey("Ben Salah", "Yassine")).isEqualTo("bensalah|yassine");
        assertThat(NameNormalizer.nameKey("Bensalah", "Yassine"))
                .isEqualTo(NameNormalizer.nameKey("Ben-Salah", "YASSINE"));
        assertThat(NameNormalizer.nameKey("بن صالح", "آية")).isEqualTo(NameNormalizer.nameKey("بنصالح", "ايه"));
        assertThat(NameNormalizer.nameKey("Ben Salah", null)).isNull();
    }

    // AC-17: sort keys per script, null when the script is incomplete
    @Test
    void sortKey_lastThenFirst() {
        assertThat(NameNormalizer.sortKey("Éloïse", "Ben")).isEqualTo("eloise ben");
        assertThat(NameNormalizer.sortKey(null, "Ben")).isNull();
    }

    // design 3.2/3.3: derived columns never exceed their column length
    @Test
    void derived_veryLongNames_truncatedToColumnLength() {
        String longName = "Œ".repeat(100);
        PersonNames names = new PersonNames(longName, longName, "ب".repeat(100), "ب".repeat(100));

        assertThat(NameNormalizer.searchText(names)).hasSizeLessThanOrEqualTo(600);
        assertThat(NameNormalizer.nameKey(longName, longName)).hasSizeLessThanOrEqualTo(200);
        assertThat(NameNormalizer.sortKey(longName, longName)).hasSizeLessThanOrEqualTo(210);
    }
}
