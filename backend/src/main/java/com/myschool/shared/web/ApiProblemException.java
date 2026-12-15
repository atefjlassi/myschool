package com.myschool.shared.web;

import lombok.Getter;
import org.springframework.http.HttpStatus;

/**
 * Business/technical failure mapped to an RFC 9457 problem with an i18n {@code code}. The message is
 * technical (logs only) and must never contain personal data.
 */
@Getter
public class ApiProblemException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public ApiProblemException(HttpStatus status, String code, String technicalMessage) {
        super(technicalMessage);
        this.status = status;
        this.code = code;
    }

    public ApiProblemException(HttpStatus status, String code, String technicalMessage, Throwable cause) {
        super(technicalMessage, cause);
        this.status = status;
        this.code = code;
    }
}
