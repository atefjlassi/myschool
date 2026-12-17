package com.myschool.academic.internal.service;

import com.myschool.academic.internal.service.AcademicYearCommand.TermCommand;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

/**
 * Field rules of an academic year and its terms (F-101 design 6.2, AC-4). Pure: no database. Terms may
 * have gaps; they must be inside the year, ordered by ordinal and not overlap (a term starting the day
 * the previous one ends overlaps).
 */
final class AcademicYearValidator {

    static final Pattern LABEL = Pattern.compile("^(\\d{4})-(\\d{4})$");
    static final long MAX_DAYS = 400;

    private AcademicYearValidator() {}

    /** @throws FieldValidationException {@code 400 request.invalid} with every field error found */
    static void validate(AcademicYearCommand command, int termsPerYear) {
        List<FieldError> errors = errors(command, termsPerYear);
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    static List<FieldError> errors(AcademicYearCommand command, int termsPerYear) {
        List<FieldError> errors = new ArrayList<>();
        if (!validLabel(command.getLabel())) {
            errors.add(new FieldError("label", ProblemCodes.ACADEMIC_YEAR_LABEL_FORMAT));
        }
        LocalDate start = command.getStartDate();
        LocalDate end = command.getEndDate();
        if (start == null) {
            errors.add(new FieldError("startDate", ProblemCodes.VALIDATION_REQUIRED));
        }
        if (end == null) {
            errors.add(new FieldError("endDate", ProblemCodes.VALIDATION_REQUIRED));
        }
        boolean yearValid = start != null && end != null;
        if (yearValid && !end.isAfter(start)) {
            errors.add(new FieldError("endDate", ProblemCodes.ACADEMIC_YEAR_END_BEFORE_START));
            yearValid = false;
        } else if (yearValid && ChronoUnit.DAYS.between(start, end) > MAX_DAYS) {
            errors.add(new FieldError("endDate", ProblemCodes.ACADEMIC_YEAR_TOO_LONG));
        }

        List<TermCommand> terms = command.getTerms() == null ? List.of() : command.getTerms();
        if (terms.size() != termsPerYear) {
            errors.add(new FieldError("terms", ProblemCodes.TERM_COUNT));
        }
        Set<Integer> ordinals = new HashSet<>();
        boolean ordinalsValid = true;
        for (int i = 0; i < terms.size(); i++) {
            TermCommand term = terms.get(i);
            String path = "terms[" + i + "]";
            if (term == null) {
                errors.add(new FieldError(path, ProblemCodes.VALIDATION_REQUIRED));
                ordinalsValid = false;
                continue;
            }
            Integer ordinal = term.getOrdinal();
            if (ordinal == null || ordinal < 1 || ordinal > termsPerYear || !ordinals.add(ordinal)) {
                errors.add(new FieldError(path + ".ordinal", ProblemCodes.TERM_ORDINAL));
                ordinalsValid = false;
            }
            LocalDate termStart = term.getStartDate();
            LocalDate termEnd = term.getEndDate();
            if (termStart == null || termEnd == null) {
                if (termStart == null) {
                    errors.add(new FieldError(path + ".startDate", ProblemCodes.VALIDATION_REQUIRED));
                }
                if (termEnd == null) {
                    errors.add(new FieldError(path + ".endDate", ProblemCodes.VALIDATION_REQUIRED));
                }
                ordinalsValid = false;
                continue;
            }
            if (!termEnd.isAfter(termStart)) {
                errors.add(new FieldError(path + ".endDate", ProblemCodes.TERM_END_BEFORE_START));
            }
            if (yearValid && termStart.isBefore(start)) {
                errors.add(new FieldError(path + ".startDate", ProblemCodes.TERM_OUTSIDE_YEAR));
            }
            if (yearValid && termEnd.isAfter(end)) {
                errors.add(new FieldError(path + ".endDate", ProblemCodes.TERM_OUTSIDE_YEAR));
            }
        }
        if (ordinalsValid) {
            List<Integer> byOrdinal = IntStream.range(0, terms.size())
                    .boxed()
                    .sorted(Comparator.comparing(i -> terms.get(i).getOrdinal()))
                    .toList();
            for (int k = 1; k < byOrdinal.size(); k++) {
                TermCommand previous = terms.get(byOrdinal.get(k - 1));
                TermCommand current = terms.get(byOrdinal.get(k));
                if (!current.getStartDate().isAfter(previous.getEndDate())) {
                    errors.add(new FieldError("terms[" + byOrdinal.get(k) + "].startDate", ProblemCodes.TERM_OVERLAP));
                }
            }
        }
        return errors;
    }

    /** {@code YYYY-YYYY} with the second year equal to the first plus one. */
    static boolean validLabel(String label) {
        if (label == null) {
            return false;
        }
        Matcher matcher = LABEL.matcher(label);
        return matcher.matches() && Integer.parseInt(matcher.group(2)) == Integer.parseInt(matcher.group(1)) + 1;
    }
}
