package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.TermRef;
import com.myschool.finance.internal.domain.FeePrice;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.service.FeePeriods.Period;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** F-104 design, "Periods", and the price that applies in a month (AC-10). */
class FeePeriodsTest {

    private static final AcademicYearRef YEAR = new AcademicYearRef(
            UUID.randomUUID(),
            UUID.randomUUID(),
            "2026-2027",
            LocalDate.parse("2026-09-15"),
            LocalDate.parse("2027-06-20"));
    private static final List<TermRef> TERMS = List.of(
            new TermRef(1, LocalDate.parse("2026-09-15"), LocalDate.parse("2026-12-13")),
            new TermRef(2, LocalDate.parse("2026-12-28"), LocalDate.parse("2027-03-14")));

    @Test
    void months_schoolYear_septemberToJune() {
        assertThat(FeePeriods.months(YEAR))
                .hasSize(10)
                .startsWith(YearMonth.of(2026, 9))
                .endsWith(YearMonth.of(2027, 6));
    }

    // the first month starts with the year and is not due before it; the last one ends with the year
    @ParameterizedTest
    @CsvSource({
        "2026-09, 2026-09-15, 2026-09-30, 2026-09-15",
        "2026-10, 2026-10-01, 2026-10-31, 2026-10-05",
        "2027-02, 2027-02-01, 2027-02-28, 2027-02-05",
        "2027-06, 2027-06-01, 2027-06-20, 2027-06-05"
    })
    void find_month_cutAtTheYear(String key, LocalDate start, LocalDate end, LocalDate due) {
        assertThat(FeePeriods.find(FeeRhythm.MONTH, key, null, YEAR, TERMS, 5))
                .contains(new Period(key, start, end, due));
    }

    @Test
    void find_termAndOnce_defaultAndGivenDueDate() {
        LocalDate due = LocalDate.parse("2027-01-10");

        assertThat(FeePeriods.find(FeeRhythm.TERM, "T2", null, YEAR, TERMS, 5))
                .get()
                .extracting(Period::dueDate)
                .isEqualTo(LocalDate.parse("2026-12-28"));
        assertThat(FeePeriods.find(FeeRhythm.TERM, "T2", due, YEAR, TERMS, 5))
                .get()
                .extracting(Period::dueDate)
                .isEqualTo(due);
        assertThat(FeePeriods.find(FeeRhythm.ONCE, "ONCE", null, YEAR, TERMS, 5))
                .contains(new Period("ONCE", YEAR.startDate(), YEAR.endDate(), null));
    }

    @ParameterizedTest
    @CsvSource({
        "MONTH, 2026-08,",
        "MONTH, 2027-07,",
        "MONTH, 2026-9,",
        "MONTH, 2026-13,",
        "MONTH, T1,",
        "MONTH, 2026-10, 2026-10-07",
        "TERM, T3,",
        "TERM, 2026-10,",
        "TERM, T1, 2026-08-01",
        "ONCE, T1,",
        "ONCE, ONCE, 2027-07-01"
    })
    void find_wrongKeyOrDate_empty(FeeRhythm rhythm, String key, LocalDate due) {
        assertThat(FeePeriods.find(rhythm, key, due, YEAR, TERMS, 5)).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({"2026-09-01, 280.000", "2026-12-01, 280.000", "2027-01-01, 290.000", "2027-05-01, 290.000"})
    void price_twoPrices_theLatestStarted(LocalDate month, BigDecimal expected) {
        List<FeePrice> prices = List.of(price("290.000", "2027-01-01"), price("280.000", "2026-09-01"));

        assertThat(EffectiveValues.price(prices, month))
                .get()
                .extracting(FeePrice::getAmount)
                .isEqualTo(expected);
    }

    // AC-10, AC-11: a price or a discount that starts later says nothing about the months before
    @Test
    void price_beforeTheFirst_empty() {
        assertThat(EffectiveValues.price(List.of(price("280.000", "2027-02-01")), LocalDate.parse("2027-01-01")))
                .isEmpty();
    }

    private static FeePrice price(String amount, String from) {
        return FeePrice.builder()
                .amount(new BigDecimal(amount))
                .fromMonth(LocalDate.parse(from))
                .build();
    }
}
