package com.myschool.identity.internal.security;

import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.audit.AuditOutcome;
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

    /**
     * 403 {@code auth.forbidden}. On {@code /api/v1/platform/**} the attempt is also audited as {@code
     * platform.access denied} with reason {@code http} (F-004 AC-12, design 3).
     */
    static final class Denied implements AccessDeniedHandler {

        static final String PLATFORM_PREFIX = "/api/v1/platform/";
        static final String REASON = "http";

        private final AuditLog auditLog;

        Denied(AuditLog auditLog) {
            this.auditLog = auditLog;
        }

        @Override
        public void handle(
                HttpServletRequest request, HttpServletResponse response, AccessDeniedException accessDeniedException)
                throws IOException {
            String path =
                    request.getRequestURI().substring(request.getContextPath().length());
            if (path.startsWith(PLATFORM_PREFIX)) {
                auditLog.recordIndependently(AuditEntry.builder(AuditLog.PLATFORM_ACCESS)
                        .outcome(AuditOutcome.DENIED)
                        .reason(REASON)
                        .errorCode(ProblemCodes.AUTH_FORBIDDEN)
                        .build());
            }
            ApiProblem.write(request, response, HttpStatus.FORBIDDEN, ProblemCodes.AUTH_FORBIDDEN);
        }
    }
}
