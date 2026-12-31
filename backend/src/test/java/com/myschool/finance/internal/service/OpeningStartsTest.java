package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.service.OpeningStarts.Start;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** F-110 AC-7 and gap 1: an old debt is late from the day it is entered. */
class OpeningStartsTest {

    @ParameterizedTest(name = "billing from {0}, entered on {1}")
    @CsvSource({
        "2027-01-01, 2027-01-04, 2026-12-31",
        "2027-01-01, 2027-05-20, 2026-12-31",
        "2027-01-01, 2027-01-01, 2026-12-31",
        "2027-01-01, 2026-12-20, 2026-12-19",
        "2026-09-01, 2026-09-15, 2026-08-31",
    })
    void dueDate_always_beforeToday(LocalDate firstMonth, LocalDate today, LocalDate expected) {
        Start start = new Start(
                new AcademicYearRef(
                        UUID.randomUUID(),
                        UUID.randomUUID(),
                        "2026-2027",
                        LocalDate.of(2026, 9, 15),
                        LocalDate.of(2027, 6, 30)),
                firstMonth);

        assertThat(start.dueDate(today)).isEqualTo(expected).isBefore(today);
    }
}
