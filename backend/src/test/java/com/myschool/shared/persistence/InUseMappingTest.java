package com.myschool.shared.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.web.ApiProblemException;
import java.sql.SQLException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;

/** F-101 AC-8 / design 6: FK violations (23503) become {@code 409 <entity>.inUse}; others are untouched. */
class InUseMappingTest {

    // AC-8
    @Test
    void inUseOr_foreignKeyViolation_conflictWithCode() {
        DataIntegrityViolationException e =
                violation("23503", "update or delete violates foreign key constraint \"fk_x\"");

        RuntimeException mapped = DataIntegrity.inUseOr(e, "class.inUse");

        assertThat(mapped).isInstanceOf(ApiProblemException.class);
        assertThat(((ApiProblemException) mapped).getStatus()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(((ApiProblemException) mapped).getCode()).isEqualTo("class.inUse");
    }

    // AC-8: other integrity errors (unique, check) are not "in use"
    @Test
    void inUseOr_otherIntegrityError_returnedUnchanged() {
        DataIntegrityViolationException unique =
                violation("23505", "duplicate key value violates unique constraint \"uq_school_class_year_name\"");
        DataIntegrityViolationException check = violation("23514", "violates check constraint \"ck_x\"");

        assertThat(DataIntegrity.inUseOr(unique, "class.inUse")).isSameAs(unique);
        assertThat(DataIntegrity.inUseOr(check, "class.inUse")).isSameAs(check);
    }

    // AC-7: the unique index race backstop is recognised by name
    @Test
    void isUniqueViolation_constraintName_matchesOnlyThatConstraint() {
        DataIntegrityViolationException unique = violation(
                "23505", "ERROR: duplicate key value violates unique constraint \"uq_school_class_year_name\"");

        assertThat(DataIntegrity.isUniqueViolation(unique, "uq_school_class_year_name"))
                .isTrue();
        assertThat(DataIntegrity.isUniqueViolation(unique, "uq_other")).isFalse();
        assertThat(DataIntegrity.isUniqueViolation(violation("23503", "x"), "uq_school_class_year_name"))
                .isFalse();
    }

    private static DataIntegrityViolationException violation(String sqlState, String message) {
        return new DataIntegrityViolationException("wrapped", new SQLException(message, sqlState));
    }
}
