package com.myschool.shared.web;

import lombok.Getter;
import org.springframework.http.HttpStatus;

/** {@code 429 request.rateLimited} with a {@code Retry-After} header (seconds). */
@Getter
public class RateLimitedException extends ApiProblemException {

    private final long retryAfterSeconds;

    public RateLimitedException(long retryAfterSeconds, String technicalMessage) {
        super(HttpStatus.TOO_MANY_REQUESTS, ProblemCodes.REQUEST_RATE_LIMITED, technicalMessage);
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
    }
}
