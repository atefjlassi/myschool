package com.myschool.shared.text;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

/** F-102 AC-4 / design 4.1: phone normalization matrix (invented numbers). */
class PhoneNumbersTest {

    // AC-4: Tunisian input, whatever the separators and prefix
    @ParameterizedTest(name = "[{0}]")
    @CsvSource(
            delimiter = '|',
            value = {
                "98 123 456|+21698123456",
                "0021698123456|+21698123456",
                "+216 98 123 456|+21698123456",
                "98123456|+21698123456",
                "98.123.456|+21698123456",
                "98-123-456|+21698123456",
                "(+216) 98 123 456|+21698123456",
                " 98 123 456 |+21698123456",
                "71 234 567|+21671234567"
            })
    void normalize_tunisianInput_e164(String raw, String expected) {
        assertThat(PhoneNumbers.normalize(raw)).contains(expected);
    }

    // AC-4: foreign numbers only with their country code (+ or 00)
    @ParameterizedTest(name = "[{0}]")
    @CsvSource(
            delimiter = '|',
            value = {"+33 6 12 34 56 78|+33612345678", "0033612345678|+33612345678", "+1 (514) 555-0100|+15145550100"})
    void normalize_foreignWithCountryCode_e164(String raw, String expected) {
        assertThat(PhoneNumbers.normalize(raw)).contains(expected);
    }

    // AC-4: 7 digits, letters, +216 with another length, 216 without + or 00 (Gate 2 correction), too long
    @ParameterizedTest(name = "[{0}]")
    @ValueSource(
            strings = {
                "9812345",
                "981234567",
                "98 12a 456",
                "abcdefgh",
                "+216 9812345",
                "+216 981234567",
                "216 98 123 456",
                "+0 98 123 456",
                "+1234567890123456",
                "0612345678",
                "   ",
                "+",
                "٩٨١٢٣٤٥٦"
            })
    void normalize_invalidInput_empty(String raw) {
        assertThat(PhoneNumbers.normalize(raw)).isEmpty();
    }

    @ParameterizedTest
    @NullAndEmptySource
    void normalize_nullOrEmpty_empty(String raw) {
        assertThat(PhoneNumbers.normalize(raw)).isEmpty();
    }

    // design 4.1: same rule as the database CHECK
    @ParameterizedTest(name = "[{0}]")
    @CsvSource({"+21698123456,true", "+33612345678,true", "21698123456,false", "+2169812345,true", "+21,false"})
    void isE164_values_matchDatabaseRule(String value, boolean expected) {
        assertThat(PhoneNumbers.isE164(value)).isEqualTo(expected);
    }
}
