package com.myschool.shared.internal.web;

import com.myschool.shared.logging.LogSafe;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.shared.web.RateLimitedException;
import jakarta.validation.ConstraintViolationException;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.dao.PessimisticLockingFailureException;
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
import org.springframework.web.method.annotation.HandlerMethodValidationException;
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
        ProblemDetail detail = ApiProblem.of(ex.getStatus(), ex.getCode(), path(request));
        ApiProblem.withErrors(detail, ex.getErrors());
        ex.getProperties().forEach(detail::setProperty);
        ResponseEntity<Object> response = problem(detail);
        if (ex instanceof RateLimitedException limited) {
            return ResponseEntity.status(response.getStatusCode())
                    .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(limited.getRetryAfterSeconds()))
                    .body(response.getBody());
        }
        return response;
    }

    /** Bean validation of path/query parameters (generated {@code @Validated} interfaces, AOP variant). */
    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<Object> handleConstraintViolation(ConstraintViolationException ex, NativeWebRequest request) {
        ProblemDetail problem = ApiProblem.of(HttpStatus.BAD_REQUEST, ProblemCodes.REQUEST_INVALID, path(request));
        List<ApiProblem.FieldError> errors = ex.getConstraintViolations().stream()
                .map(violation -> new ApiProblem.FieldError(
                        lastNode(violation.getPropertyPath().toString()),
                        constraintCode(
                                violation
                                        .getConstraintDescriptor()
                                        .getAnnotation()
                                        .annotationType()
                                        .getSimpleName(),
                                violation.getInvalidValue())))
                .toList();
        ApiProblem.withErrors(problem, errors);
        return problem(problem);
    }

    /** Concurrent update detected by JPA {@code @Version}: {@code 409 resource.conflict}. */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    ResponseEntity<Object> handleOptimisticLock(OptimisticLockingFailureException ex, NativeWebRequest request) {
        return problem(ApiProblem.of(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, path(request)));
    }

    /** Same for a lock-time version check ({@code EntityManager.lock}, not translated by Spring Data). */
    @ExceptionHandler(jakarta.persistence.OptimisticLockException.class)
    ResponseEntity<Object> handleJpaOptimisticLock(
            jakarta.persistence.OptimisticLockException ex, NativeWebRequest request) {
        return problem(ApiProblem.of(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, path(request)));
    }

    /**
     * A deadlock, or a lock not obtained in time: nothing was written, the user starts again. Only the type is logged:
     * the message of the database quotes the statement.
     */
    @ExceptionHandler({
        PessimisticLockingFailureException.class,
        jakarta.persistence.PessimisticLockException.class,
        jakarta.persistence.LockTimeoutException.class
    })
    ResponseEntity<Object> handleLockFailure(RuntimeException ex, NativeWebRequest request) {
        log.warn("lock_failure exception={} path={}", ex.getClass().getSimpleName(), path(request));
        return problem(ApiProblem.of(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, path(request)));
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

    /** Bean validation of path/query parameters (Spring MVC built-in method validation variant). */
    @Override
    protected ResponseEntity<Object> handleHandlerMethodValidationException(
            HandlerMethodValidationException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        ProblemDetail problem = ApiProblem.of(HttpStatus.BAD_REQUEST, ProblemCodes.REQUEST_INVALID, path(request));
        List<ApiProblem.FieldError> errors = new java.util.ArrayList<>();
        ex.getParameterValidationResults()
                .forEach(result -> result.getResolvableErrors()
                        .forEach(error -> errors.add(new ApiProblem.FieldError(
                                result.getMethodParameter().getParameterName(),
                                constraintCode(
                                        error.getCodes() == null ? null : lastCode(error.getCodes()),
                                        result.getArgument())))));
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
        return constraintCode(error.getCode(), error.getRejectedValue());
    }

    /**
     * Field code of a bean-validation constraint: required, too long, format (pattern/email) or invalid.
     * A {@code Size} violation of a non-empty value is "too long" (every {@code minLength} of the
     * contract is 1, so a too-short value is an empty one, i.e. "required").
     */
    static String constraintCode(@Nullable String constraint, @Nullable Object value) {
        if (constraint == null) {
            return ProblemCodes.VALIDATION_INVALID;
        }
        return switch (constraint) {
            case "NotNull", "NotBlank", "NotEmpty" -> ProblemCodes.VALIDATION_REQUIRED;
            case "Size" -> isEmpty(value) ? ProblemCodes.VALIDATION_REQUIRED : ProblemCodes.VALIDATION_TOO_LONG;
            case "Pattern", "Email" -> ProblemCodes.VALIDATION_FORMAT;
            default -> ProblemCodes.VALIDATION_INVALID;
        };
    }

    private static boolean isEmpty(@Nullable Object value) {
        return value == null
                || (value instanceof CharSequence text && text.isEmpty())
                || (value instanceof java.util.Collection<?> collection && collection.isEmpty());
    }

    private static String lastCode(String[] codes) {
        // codes go from specific ("Size.target.field") to generic ("Size")
        return codes[codes.length - 1];
    }

    private static String lastNode(String propertyPath) {
        int dot = propertyPath.lastIndexOf('.');
        return dot < 0 ? propertyPath : propertyPath.substring(dot + 1);
    }

    /** Request path for {@code instance}; secret invitation tokens are masked (F-004 design 6.6). */
    private static @Nullable String path(WebRequest request) {
        return request instanceof ServletWebRequest servlet
                ? LogSafe.maskPath(servlet.getRequest().getRequestURI())
                : null;
    }
}
