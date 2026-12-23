package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.TermRef;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;

/**
 * The periods of a school year (F-104 design, "Periods"): months, terms, or the whole year for a fee charged
 * once. Pure functions.
 */
final class FeePeriods {

    static final String ONCE = "ONCE";
    private static final String TERM_PREFIX = "T";

    /** @param dueDate null = due on arrival ({@code ONCE} only) */
    record Period(
            String key,
            LocalDate startDate,
            LocalDate endDate,
            @Nullable LocalDate dueDate) {}

    private FeePeriods() {}

    /** Every month of the year, the first and last cut at the year's dates. */
    static List<YearMonth> months(AcademicYearRef year) {
        YearMonth last = YearMonth.from(year.endDate());
        return Stream.iterate(YearMonth.from(year.startDate()), m -> !m.isAfter(last), m -> m.plusMonths(1))
                .toList();
    }

    static Period month(YearMonth month, AcademicYearRef year, int dueDay) {
        LocalDate start = later(month.atDay(1), year.startDate());
        LocalDate end = month.atEndOfMonth().isAfter(year.endDate()) ? year.endDate() : month.atEndOfMonth();
        return new Period(month.toString(), start, end, later(month.atDay(dueDay), start));
    }

    /**
     * The period named {@code key}, or empty when it does not fit the rhythm or the year. {@code dueDate} is
     * read for terms (default: their first day) and {@code ONCE}, and must be inside the year.
     */
    static Optional<Period> find(
            FeeRhythm rhythm,
            @Nullable String key,
            @Nullable LocalDate dueDate,
            AcademicYearRef year,
            List<TermRef> terms,
            int dueDay) {
        if (key == null || dueDate != null && (rhythm == FeeRhythm.MONTH || !inside(dueDate, year))) {
            return Optional.empty();
        }
        return switch (rhythm) {
            case ONCE ->
                ONCE.equals(key)
                        ? Optional.of(
                                new Period(ONCE, dueDate == null ? year.startDate() : dueDate, year.endDate(), dueDate))
                        : Optional.empty();
            case TERM ->
                terms.stream()
                        .filter(term -> key.equals(TERM_PREFIX + term.ordinal()))
                        .findFirst()
                        .map(term -> new Period(
                                key, term.startDate(), term.endDate(), dueDate == null ? term.startDate() : dueDate));
            case MONTH ->
                parse(key).filter(month -> months(year).contains(month)).map(month -> month(month, year, dueDay));
        };
    }

    /** {@code yyyy-MM}, strictly. */
    static Optional<YearMonth> parse(@Nullable String value) {
        try {
            return value == null || value.length() != 7 ? Optional.empty() : Optional.of(YearMonth.parse(value));
        } catch (DateTimeParseException e) {
            return Optional.empty();
        }
    }

    /** First day of a month of the school year, or {@code 400 fee.monthInvalid} on {@code field}. */
    static LocalDate monthOf(AcademicYearRef year, @Nullable String value, String field) {
        return parse(value)
                .filter(months(year)::contains)
                .map(month -> month.atDay(1))
                .orElseThrow(() -> new FieldValidationException(field, ProblemCodes.FEE_MONTH_INVALID));
    }

    private static boolean inside(LocalDate date, AcademicYearRef year) {
        return !date.isBefore(year.startDate()) && !date.isAfter(year.endDate());
    }

    private static LocalDate later(LocalDate a, LocalDate b) {
        return a.isAfter(b) ? a : b;
    }
}
