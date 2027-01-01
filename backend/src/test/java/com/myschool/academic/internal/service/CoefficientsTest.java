package com.myschool.academic.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** F-201 AC-7, AC-8: the rules of a coefficient. */
class CoefficientsTest {

    @ParameterizedTest
    @CsvSource({"0.01", "1", "1.5", "2.50", "20", "20.00"})
    void error_inRange_none(BigDecimal coefficient) {
        assertThat(Coefficients.error(true, coefficient)).isNull();
    }

    @ParameterizedTest
    @CsvSource({
        "0,coefficient.outOfRange",
        "0.00,coefficient.outOfRange",
        "-1,coefficient.outOfRange",
        "20.01,coefficient.outOfRange",
        "25,coefficient.outOfRange",
        "1.555,validation.format"
    })
    void error_wrong_fieldCode(BigDecimal coefficient, String code) {
        assertThat(Coefficients.error(true, coefficient)).isEqualTo(code);
    }

    @Test
    void error_notCounted_onlyWithoutCoefficient() {
        assertThat(Coefficients.error(false, null)).isNull();
        assertThat(Coefficients.error(true, null)).isNull();
        assertThat(Coefficients.error(false, BigDecimal.ONE)).isEqualTo("coefficient.notAllowed");
    }

    @Test
    void text_andTotal_withoutUselessZeros() {
        assertThat(Coefficients.text(new BigDecimal("1.50"))).isEqualTo("1.5");
        assertThat(Coefficients.text(new BigDecimal("10.00"))).isEqualTo("10");
        assertThat(Coefficients.text(
                        Coefficients.total(Arrays.asList(new BigDecimal("4.00"), null, new BigDecimal("1.50")))))
                .isEqualTo("5.5");
    }

    @Test
    void same_ignoresScaleAndHandlesNull() {
        assertThat(Coefficients.same(new BigDecimal("2.00"), new BigDecimal("2")))
                .isTrue();
        assertThat(Coefficients.same(null, null)).isTrue();
        assertThat(Coefficients.same(null, BigDecimal.ONE)).isFalse();
    }
}
