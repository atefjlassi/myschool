package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** F-105 AC-44: amounts in words. The Arabic is [VERIFY] by a native speaker. */
class AmountInWordsTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            0.000       | Zéro dinar
            1.000       | Un dinar
            2.000       | Deux dinars
            3.000       | Trois dinars
            10.000      | Dix dinars
            11.000      | Onze dinars
            16.000      | Seize dinars
            17.000      | Dix-sept dinars
            20.000      | Vingt dinars
            21.000      | Vingt et un dinars
            22.000      | Vingt-deux dinars
            70.000      | Soixante-dix dinars
            71.000      | Soixante et onze dinars
            72.000      | Soixante-douze dinars
            79.000      | Soixante-dix-neuf dinars
            80.000      | Quatre-vingts dinars
            81.000      | Quatre-vingt-un dinars
            90.000      | Quatre-vingt-dix dinars
            91.000      | Quatre-vingt-onze dinars
            99.000      | Quatre-vingt-dix-neuf dinars
            100.000     | Cent dinars
            101.000     | Cent un dinars
            180.000     | Cent quatre-vingts dinars
            200.000     | Deux cents dinars
            210.000     | Deux cent dix dinars
            280.000     | Deux cent quatre-vingts dinars
            1000.000    | Mille dinars
            1001.000    | Mille un dinars
            1999.000    | Mille neuf cent quatre-vingt-dix-neuf dinars
            2000.000    | Deux mille dinars
            2222.000    | Deux mille deux cent vingt-deux dinars
            11000.000   | Onze mille dinars
            80000.000   | Quatre-vingt mille dinars
            200000.000  | Deux cent mille dinars
            1000000.000 | Un million de dinars
            1000001.000 | Un million un dinars
            200000000.000 | Deux cents millions de dinars
            0.001       | Un millime
            0.002       | Deux millimes
            0.500       | Cinq cents millimes
            1.250       | Un dinar et deux cent cinquante millimes
            21.011      | Vingt et un dinars et onze millimes
            """)
    void french(String amount, String words) {
        assertThat(FrenchAmount.words(new BigDecimal(amount))).isEqualTo(words);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            0.000       | صفر دينار
            1.000       | دينار واحد
            2.000       | ديناران
            3.000       | ثلاثة دنانير
            8.000       | ثمانية دنانير
            10.000      | عشرة دنانير
            11.000      | أحد عشر دينارا
            12.000      | اثنا عشر دينارا
            13.000      | ثلاثة عشر دينارا
            20.000      | عشرون دينارا
            21.000      | واحد وعشرون دينارا
            71.000      | واحد وسبعون دينارا
            80.000      | ثمانون دينارا
            81.000      | واحد وثمانون دينارا
            91.000      | واحد وتسعون دينارا
            99.000      | تسعة وتسعون دينارا
            100.000     | مائة دينار
            101.000     | مائة دينار ودينار واحد
            102.000     | مائة دينار وديناران
            103.000     | مائة وثلاثة دنانير
            111.000     | مائة وأحد عشر دينارا
            200.000     | مائتا دينار
            210.000     | مائتان وعشرة دنانير
            300.000     | ثلاثمائة دينار
            1000.000    | ألف دينار
            1001.000    | ألف دينار ودينار واحد
            1100.000    | ألف ومائة دينار
            1200.000    | ألف ومائتا دينار
            1999.000    | ألف وتسعمائة وتسعة وتسعون دينارا
            2000.000    | ألفا دينار
            2222.000    | ألفان ومائتان واثنان وعشرون دينارا
            3000.000    | ثلاثة آلاف دينار
            11000.000   | أحد عشر ألف دينار
            11500.000   | أحد عشر ألفا وخمسمائة دينار
            200000.000  | مائتا ألف دينار
            1000000.000 | مليون دينار
            2000000.000 | مليونا دينار
            0.001       | مليم واحد
            0.002       | مليمان
            0.003       | ثلاثة مليمات
            0.010       | عشرة مليمات
            0.011       | أحد عشر مليما
            0.100       | مائة مليم
            0.250       | مائتان وخمسون مليما
            0.500       | خمسمائة مليم
            210.500     | مائتان وعشرة دنانير وخمسمائة مليم
            """)
    void arabic(String amount, String words) {
        assertThat(ArabicAmount.words(new BigDecimal(amount))).isEqualTo(words);
    }

    // 0 to 1 999, and as many millimes: no two amounts read the same, and the noun is always there
    @Test
    void everyAmount_differentWords() {
        Set<String> french = new HashSet<>();
        Set<String> arabic = new HashSet<>();
        for (int n = 0; n < 2_000; n++) {
            BigDecimal dinars = BigDecimal.valueOf(n).setScale(3);
            assertThat(french.add(FrenchAmount.words(dinars))).as("" + n).isTrue();
            assertThat(arabic.add(ArabicAmount.words(dinars))).as("" + n).isTrue();
            if (n > 0) {
                BigDecimal millimes = BigDecimal.valueOf(n, 3);
                assertThat(french.add(FrenchAmount.words(millimes))).as("m" + n).isEqualTo(n % 1000 != 0);
                assertThat(arabic.add(ArabicAmount.words(millimes))).as("m" + n).isEqualTo(n % 1000 != 0);
            }
        }
        assertThat(french).allMatch(words -> words.matches(".*(dinars?|millimes?)$"));
        assertThat(french).allMatch(words -> !words.contains("  ") && !words.contains("-un-"));
        assertThat(arabic).allMatch(words -> !words.contains("  ") && words.matches("[\\p{IsArabic} ]+"));
    }
}
