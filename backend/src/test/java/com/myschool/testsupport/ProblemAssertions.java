package com.myschool.testsupport;

import static org.assertj.core.api.Assertions.assertThat;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

/** Contract shape of RFC 9457 problems ({@code ProblemDetail} schema in openapi.yaml). */
public final class ProblemAssertions {

    private ProblemAssertions() {}

    public static void assertProblem(MvcTestResult result, HttpStatus status, String code) {
        assertThat(result)
                .hasStatus(status)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.code").isEqualTo(code);
                    assertThat(json).extractingPath("$.status").isEqualTo(status.value());
                    assertThat(json).extractingPath("$.type").isEqualTo("about:blank");
                    assertThat(json).extractingPath("$.title").asString().isNotBlank();
                });
    }
}
