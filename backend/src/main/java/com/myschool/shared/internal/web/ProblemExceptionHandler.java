package com.myschool.shared.internal.web;

import com.myschool.shared.logging.LogSafe;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Every error leaves the API as {@code application/problem+json} with an i18n {@code code}
 * (backend/CLAUDE.md, F-002 design section 5.4). Never returns FR/AR text, stack traces or personal
 * data.
 */
@Slf4j
@RestControllerAdvice
class ProblemExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler(ApiProblemException.class)
    ResponseEntity<Object> handleApiProblem(ApiProblemException ex, NativeWebRequest request) {
        if (ex.getStatus().is5xxServerError()) {
            log.error("API problem {}: {}", ex.getCode(), ex.getMessage());
        }
        return problem(ApiProblem.of(ex.getStatus(), ex.getCode(), path(request)));
    }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<Object> handleAccessDenied(AccessDeniedException ex, NativeWebRequest request) {
        return problem(ApiProblem.of(HttpStatus.FORBIDDEN, ProblemCodes.AUTH_FORBIDDEN, path(request)));
    }

    @ExceptionHandler(AuthenticationException.class)
    ResponseEntity<Object> handleAuthentication(AuthenticationException ex, NativeWebRequest request) {
        return problem(ApiProblem.of(HttpStatus.UNAUTHORIZED, ProblemCodes.AUTH_UNAUTHENTICATED, path(request)));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Object> handleUnexpected(Exception ex, NativeWebRequest request) {
        // Exception classes and frames only: messages may carry row values (PII).
        log.error("Unhandled exception {} on {}", ex.getClass().getName(), path(request), LogSafe.sanitize(ex));
        return problem(ApiProblem.of(HttpStatus.INTERNAL_SERVER_ERROR, ProblemCodes.SERVER_ERROR, path(request)));
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        ProblemDetail problem = ApiProblem.of(HttpStatus.BAD_REQUEST, ProblemCodes.REQUEST_INVALID, path(request));
        List<ApiProblem.FieldError> errors = ex.getBindingResult().getFieldErrors().stream()
                .map(error -> new ApiProblem.FieldError(error.getField(), fieldCode(error)))
                .toList();
        ApiProblem.withErrors(problem, errors);
        return problem(problem);
    }

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return problem(ApiProblem.of(HttpStatus.BAD_REQUEST, ProblemCodes.REQUEST_MALFORMED, path(request)));
    }

    /** Every other Spring MVC exception (404, 405, 415...): keep the status, add a generic code. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception ex, @Nullable Object body, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        String code = status.is4xxClientError() ? ProblemCodes.REQUEST_INVALID : ProblemCodes.SERVER_ERROR;
        ProblemDetail problem = ApiProblem.of(status, code, path(request));
        return ResponseEntity.status(status)
                .headers(headers)
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(ApiProblem.toMap(problem));
    }

    private static ResponseEntity<Object> problem(ProblemDetail problem) {
        return ResponseEntity.status(problem.getStatus())
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(ApiProblem.toMap(problem));
    }

    private static String fieldCode(FieldError error) {
        String constraint = error.getCode();
        return "NotNull".equals(constraint) || "NotBlank".equals(constraint) || "NotEmpty".equals(constraint)
                ? ProblemCodes.VALIDATION_REQUIRED
                : ProblemCodes.VALIDATION_INVALID;
    }

    private static @Nullable String path(WebRequest request) {
        return request instanceof ServletWebRequest servlet
                ? servlet.getRequest().getRequestURI()
                : null;
    }
}
