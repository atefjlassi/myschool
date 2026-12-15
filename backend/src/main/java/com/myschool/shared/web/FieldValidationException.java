package com.myschool.shared.web;

import java.util.List;
import lombok.Getter;
import org.springframework.http.HttpStatus;

/**
 * {@code 400 request.invalid} with field errors, for rules checked by services after bean validation
 * (normalised formats, merge-patch nulls on required properties).
 */
@Getter
public class FieldValidationException extends ApiProblemException {

    private final List<ApiProblem.FieldError> errors;

    public FieldValidationException(String field, String code) {
        super(HttpStatus.BAD_REQUEST, ProblemCodes.REQUEST_INVALID, "Invalid field " + field);
        this.errors = List.of(new ApiProblem.FieldError(field, code));
    }
}
