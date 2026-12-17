package com.myschool.academic.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.academic.internal.service.AcademicYearCommand.TermCommand;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.FieldValidationException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** F-101 AC-4 / design 6.2: field rules of an academic year and its terms. */
class AcademicYearValidatorTest {

    private static final int TERMS = 3;

    // AC-4: contiguous or with gaps, non-overlapping, inside the year
    @Test
    void errors_validYearWithGaps_none() {
        assertThat(AcademicYearValidator.errors(valid(), TERMS)).isEmpty();
    }

    // AC-4: contiguous terms (next day) are fine
    @Test
    void errors_contiguousTerms_none() {
        AcademicYearCommand command = valid();
        command.getTerms().get(1).setStartDate(LocalDate.parse("2026-12-20"));
        command.getTerms().get(2).setStartDate(LocalDate.parse("2027-03-14"));

        assertThat(AcademicYearValidator.errors(command, TERMS)).isEmpty();
    }

    static Stream<Arguments> violations() {
        return Stream.of(
                Arguments.of(
                        "label 2026-2028",
                        (Mutation) c -> c.setLabel("2026-2028"),
                        "label",
                        "academicYear.labelFormat"),
                Arguments.of("label 26-27", (Mutation) c -> c.setLabel("26-27"), "label", "academicYear.labelFormat"),
                Arguments.of(
                        "end before start",
                        (Mutation) c -> c.setEndDate(LocalDate.parse("2026-09-01")),
                        "endDate",
                        "academicYear.endBeforeStart"),
                Arguments.of(
                        "end equals start",
                        (Mutation) c -> c.setEndDate(LocalDate.parse("2026-09-15")),
                        "endDate",
                        "academicYear.endBeforeStart"),
                Arguments.of(
                        "more than 400 days",
                        (Mutation) c -> {
                            c.setEndDate(LocalDate.parse("2027-12-31"));
                        },
                        "endDate",
                        "academicYear.tooLong"),
                Arguments.of("2 terms", (Mutation) c -> c.getTerms().removeLast(), "terms", "term.count"),
                Arguments.of(
                        "4 terms",
                        (Mutation) c -> c.getTerms().add(term(4, "2027-06-01", "2027-06-10")),
                        "terms",
                        "term.count"),
                Arguments.of(
                        "duplicate ordinal",
                        (Mutation) c -> c.getTerms().get(2).setOrdinal(2),
                        "terms[2].ordinal",
                        "term.ordinal"),
                Arguments.of(
                        "ordinal out of range",
                        (Mutation) c -> c.getTerms().get(2).setOrdinal(5),
                        "terms[2].ordinal",
                        "term.ordinal"),
                Arguments.of(
                        "term ends before it starts",
                        (Mutation) c -> c.getTerms().get(0).setEndDate(LocalDate.parse("2026-09-10")),
                        "terms[0].endDate",
                        "term.endBeforeStart"),
                Arguments.of(
                        "term starts before the year",
                        (Mutation) c -> c.getTerms().get(0).setStartDate(LocalDate.parse("2026-09-01")),
                        "terms[0].startDate",
                        "term.outsideYear"),
                Arguments.of(
                        "term ends after the year",
                        (Mutation) c -> c.getTerms().get(2).setEndDate(LocalDate.parse("2027-07-10")),
                        "terms[2].endDate",
                        "term.outsideYear"),
                Arguments.of(
                        "touching terms",
                        (Mutation) c -> c.getTerms().get(1).setStartDate(LocalDate.parse("2026-12-19")),
                        "terms[1].startDate",
                        "term.overlap"),
                Arguments.of(
                        "overlapping terms",
                        (Mutation) c -> c.getTerms().get(2).setStartDate(LocalDate.parse("2027-03-01")),
                        "terms[2].startDate",
                        "term.overlap"));
    }

    // AC-4: every violation is a field error with its code
    @ParameterizedTest(name = "{0}")
    @MethodSource("violations")
    void errors_violation_fieldErrorWithCode(String name, Mutation mutation, String field, String code) {
        AcademicYearCommand command = valid();
        mutation.apply(command);

        assertThat(AcademicYearValidator.errors(command, TERMS)).contains(new FieldError(field, code));
    }

    // AC-4: terms given out of order are compared by ordinal; overlap reported on the later term's index
    @Test
    void errors_termsOutOfRequestOrder_comparedByOrdinal() {
        AcademicYearCommand command = valid();
        List<TermCommand> reversed = new ArrayList<>(command.getTerms().reversed());
        command.setTerms(reversed);

        assertThat(AcademicYearValidator.errors(command, TERMS)).isEmpty();

        reversed.get(1).setStartDate(LocalDate.parse("2026-12-01")); // ordinal 2 overlaps ordinal 1
        assertThat(AcademicYearValidator.errors(command, TERMS))
                .containsExactly(new FieldError("terms[1].startDate", "term.overlap"));
    }

    // AC-4: validate throws 400 request.invalid with all errors
    @Test
    void validate_invalid_throwsFieldValidation() {
        AcademicYearCommand command = valid();
        command.setLabel("2026");
        command.getTerms().removeLast();

        assertThatThrownBy(() -> AcademicYearValidator.validate(command, TERMS))
                .isInstanceOf(FieldValidationException.class)
                .satisfies(e -> assertThat(((FieldValidationException) e).getErrors())
                        .contains(
                                new FieldError("label", "academicYear.labelFormat"),
                                new FieldError("terms", "term.count")));
    }

    // Design 6.2: the term count is configuration (semesters = 2)
    @Test
    void errors_configuredTwoTerms_threeTermsRejected() {
        assertThat(AcademicYearValidator.errors(valid(), 2)).contains(new FieldError("terms", "term.count"));
    }

    @FunctionalInterface
    interface Mutation {
        void apply(AcademicYearCommand command);
    }

    static AcademicYearCommand valid() {
        return AcademicYearCommand.builder()
                .label("2026-2027")
                .startDate(LocalDate.parse("2026-09-15"))
                .endDate(LocalDate.parse("2027-06-30"))
                .terms(new ArrayList<>(List.of(
                        term(1, "2026-09-15", "2026-12-19"),
                        term(2, "2027-01-04", "2027-03-13"),
                        term(3, "2027-03-29", "2027-06-30"))))
                .build();
    }

    static TermCommand term(int ordinal, String start, String end) {
        return TermCommand.builder()
                .ordinal(ordinal)
                .startDate(LocalDate.parse(start))
                .endDate(LocalDate.parse(end))
                .build();
    }
}
