package com.myschool.academic.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.academic.internal.domain.AcademicYear;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/** F-101 AC-13: the one rule for the current school year. */
class CurrentYearTest {

    private static final AcademicYear Y2025 = year("2025-2026", "2025-09-15", "2026-06-30");
    private static final AcademicYear Y2026 = year("2026-2027", "2026-09-15", "2027-06-30");
    private static final List<AcademicYear> YEARS = List.of(Y2026, Y2025);

    @Test
    void currentYear_insideAYear_thatYear() {
        assertThat(AcademicStructureService.currentYearEntity(YEARS, LocalDate.parse("2026-06-30")))
                .containsSame(Y2025);
        assertThat(AcademicStructureService.currentYearEntity(YEARS, LocalDate.parse("2026-12-22")))
                .containsSame(Y2026);
    }

    @Test
    void currentYear_summerBreak_nextYear() {
        assertThat(AcademicStructureService.currentYearEntity(YEARS, LocalDate.parse("2026-07-20")))
                .containsSame(Y2026);
    }

    @Test
    void currentYear_afterEveryYear_mostRecent() {
        assertThat(AcademicStructureService.currentYearEntity(YEARS, LocalDate.parse("2027-08-01")))
                .containsSame(Y2026);
    }

    @Test
    void currentYear_noYear_empty() {
        assertThat(AcademicStructureService.currentYearEntity(List.of(), LocalDate.parse("2026-12-22")))
                .isEmpty();
    }

    private static AcademicYear year(String label, String start, String end) {
        return AcademicYear.builder()
                .label(label)
                .startDate(LocalDate.parse(start))
                .endDate(LocalDate.parse(end))
                .build();
    }
}
