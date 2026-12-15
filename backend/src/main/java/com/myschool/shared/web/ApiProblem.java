package com.myschool.shared.web;

import com.myschool.shared.logging.LogSafe;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import tools.jackson.databind.json.JsonMapper;

/**
 * Builds the RFC 9457 problems of the contract ({@code ProblemDetail} schema): {@code type},
 * {@code title}, {@code status}, {@code code}, optional {@code instance}, {@code errors}.
 */
public final class ApiProblem {

    public static final String ABOUT_BLANK = "about:blank";
    public static final String CODE = "code";
    public static final String ERRORS = "errors";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private ApiProblem() {}

    public static ProblemDetail of(HttpStatusCode status, String code, String instance) {
        ProblemDetail problem = ProblemDetail.forStatus(status);
        problem.setType(URI.create(ABOUT_BLANK));
        problem.setProperty(CODE, code);
        if (instance != null) {
            problem.setInstance(URI.create(instance));
        }
        return problem;
    }

    /** Field error item of {@code errors[]}. */
    public record FieldError(String field, String code) {}

    public static void withErrors(ProblemDetail problem, List<FieldError> errors) {
        if (!errors.isEmpty()) {
            problem.setProperty(ERRORS, errors);
        }
    }

    /**
     * Writes a problem directly to the servlet response (security filters, entry points), outside
     * Spring MVC message conversion.
     */
    public static void write(
            HttpServletRequest request, HttpServletResponse response, HttpStatusCode status, String code)
            throws IOException {
        ProblemDetail problem = of(status, code, LogSafe.maskPath(request.getRequestURI()));
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(JSON.writeValueAsString(toMap(problem)));
        response.getWriter().flush();
    }

    public static Map<String, Object> toMap(ProblemDetail problem) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", problem.getType().toString());
        body.put("title", problem.getTitle());
        body.put("status", problem.getStatus());
        if (problem.getDetail() != null) {
            body.put("detail", problem.getDetail());
        }
        if (problem.getInstance() != null) {
            body.put("instance", problem.getInstance().toString());
        }
        if (problem.getProperties() != null) {
            body.putAll(problem.getProperties());
        }
        return body;
    }
}
