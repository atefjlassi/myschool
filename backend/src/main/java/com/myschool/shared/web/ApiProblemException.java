package com.myschool.shared.web;

import java.util.List;
import java.util.Map;
import lombok.Getter;
import org.springframework.http.HttpStatus;

/**
 * Business/technical failure mapped to an RFC 9457 problem with an i18n {@code code}. The message is
 * technical (logs only) and must never contain personal data. {@code errors} lists the fields or items
 * concerned (validation, or the items of a 409; F-101).
 */
@Getter
public class ApiProblemException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final List<ApiProblem.FieldError> errors;

    /** Extra top-level problem properties (e.g. F-102 {@code duplicates}); ids and codes or projected data. */
    private final Map<String, Object> properties;

    public ApiProblemException(HttpStatus status, String code, String technicalMessage) {
        this(status, code, technicalMessage, List.of());
    }

    public ApiProblemException(HttpStatus status, String code, String technicalMessage, Throwable cause) {
        super(technicalMessage, cause);
        this.status = status;
        this.code = code;
        this.errors = List.of();
        this.properties = Map.of();
    }

    public ApiProblemException(
            HttpStatus status, String code, String technicalMessage, List<ApiProblem.FieldError> errors) {
        super(technicalMessage);
        this.status = status;
        this.code = code;
        this.errors = List.copyOf(errors);
        this.properties = Map.of();
    }

    public ApiProblemException(
            HttpStatus status,
            String code,
            String technicalMessage,
            List<ApiProblem.FieldError> errors,
            Map<String, Object> properties) {
        super(technicalMessage);
        this.status = status;
        this.code = code;
        this.errors = List.copyOf(errors);
        this.properties = Map.copyOf(properties);
    }

    public static ApiProblemException notFound(String code) {
        return new ApiProblemException(HttpStatus.NOT_FOUND, code, "Not found: " + code);
    }

    public static ApiProblemException conflict(String code) {
        return new ApiProblemException(HttpStatus.CONFLICT, code, "Conflict: " + code);
    }

    public static ApiProblemException conflict(String code, List<ApiProblem.FieldError> errors) {
        return new ApiProblemException(HttpStatus.CONFLICT, code, "Conflict: " + code, errors);
    }
}
