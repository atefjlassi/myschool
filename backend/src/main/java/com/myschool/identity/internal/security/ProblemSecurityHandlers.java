package com.myschool.identity.internal.security;

import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ProblemCodes;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.server.resource.web.BearerTokenAuthenticationEntryPoint;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;

/** 401 / 403 written as RFC 9457 problems from the security filter chain. */
final class ProblemSecurityHandlers {

    private ProblemSecurityHandlers() {}

    /** 401 {@code auth.unauthenticated}; keeps the RFC 6750 {@code WWW-Authenticate} header. */
    static final class EntryPoint implements AuthenticationEntryPoint {

        private final BearerTokenAuthenticationEntryPoint bearer = new BearerTokenAuthenticationEntryPoint();

        @Override
        public void commence(
                HttpServletRequest request, HttpServletResponse response, AuthenticationException authException)
                throws IOException {
            bearer.commence(request, response, authException);
            ApiProblem.write(request, response, HttpStatus.UNAUTHORIZED, ProblemCodes.AUTH_UNAUTHENTICATED);
        }
    }

    /** 403 {@code auth.forbidden}. */
    static final class Denied implements AccessDeniedHandler {

        @Override
        public void handle(
                HttpServletRequest request, HttpServletResponse response, AccessDeniedException accessDeniedException)
                throws IOException {
            ApiProblem.write(request, response, HttpStatus.FORBIDDEN, ProblemCodes.AUTH_FORBIDDEN);
        }
    }
}
