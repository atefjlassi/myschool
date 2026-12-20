package com.myschool.student.internal.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.web.ApiProblem;
import com.myschool.student.PersonNames;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** F-102 AC-5, design 4.2: {@link NameNormalizer#validate} codes and indexed paths. */
class PersonNameValidationTest {

    private static List<String> errors(PersonNames names, String prefix) {
        List<ApiProblem.FieldError> errors = new ArrayList<>();
        NameNormalizer.validate(names, prefix, errors);
        return errors.stream().map(error -> error.field() + ":" + error.code()).toList();
    }

    @Test
    void validate_completeFrenchOnly_noErrorAndCleaned() {
        List<ApiProblem.FieldError> errors = new ArrayList<>();
        PersonNames cleaned = NameNormalizer.validate(new PersonNames(" ben  salah ", "o'neil", "", null), "", errors);

        assertThat(errors).isEmpty();
        assertThat(cleaned.lastNameFr()).isEqualTo("Ben Salah");
        assertThat(cleaned.firstNameFr()).isEqualTo("O'Neil");
        assertThat(cleaned.lastNameAr()).isNull();
    }

    @Test
    void validate_nothing_nameMissingOnLastNameFr() {
        assertThat(errors(new PersonNames(null, " ", null, null), "student."))
                .containsExactly("student.lastNameFr:person.nameMissing");
    }

    @Test
    void validate_incompletePairs_missingOnEmptyOne() {
        assertThat(errors(new PersonNames("Testeur", null, null, "طفل"), "guardians[2]."))
                .containsExactly(
                        "guardians[2].firstNameFr:person.firstNameMissing",
                        "guardians[2].lastNameAr:person.lastNameMissing");
    }

    @Test
    void validate_wrongScripts_latinOnlyArabicOnly() {
        assertThat(errors(new PersonNames("صالح", "Ali", "Salah", "علي"), ""))
                .containsExactly("lastNameFr:person.latinOnly", "lastNameAr:person.arabicOnly");
    }

    @Test
    void validate_tooLong_validationTooLong() {
        assertThat(errors(new PersonNames("A".repeat(101), "Ali", null, null), ""))
                .containsExactly("lastNameFr:validation.tooLong");
    }
}
