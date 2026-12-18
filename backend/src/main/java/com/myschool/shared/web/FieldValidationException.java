package com.myschool.shared.web;

import java.util.List;
import org.springframework.http.HttpStatus;

/**
 * {@code 400 request.invalid} with field errors, for rules checked by services after bean validation
 * (normalised formats, merge-patch nulls on required properties, F-101 business field codes).
 */
public class FieldValidationException extends ApiProblemException {

    public FieldValidationException(String field, String code) {
        this(List.of(new ApiProblem.FieldError(field, code)));
    }

    public FieldValidationException(List<ApiProblem.FieldError> errors) {
        super(HttpStatus.BAD_REQUEST, ProblemCodes.REQUEST_INVALID, "Invalid fields " + fields(errors), errors);
        if (errors.isEmpty()) {
            throw new IllegalArgumentException("At least one field error is required");
        }
    }

    private static String fields(List<ApiProblem.FieldError> errors) {
        return errors.stream().map(ApiProblem.FieldError::field).toList().toString();
    }
}
