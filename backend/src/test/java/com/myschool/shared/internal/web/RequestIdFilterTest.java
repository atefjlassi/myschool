package com.myschool.shared.internal.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** F-004 AC-17: request id in the MDC (audit rows) and echoed on the response. */
class RequestIdFilterTest {

    private final RequestIdFilter filter = new RequestIdFilter();

    // AC-17: a valid incoming X-Request-Id is kept
    @Test
    void doFilter_validHeader_keptInMdcAndEchoed() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/me");
        request.addHeader("X-Request-Id", "bff-1234-abcd");
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicReference<String> inside = new AtomicReference<>();

        filter.doFilter(request, response, (req, res) -> inside.set(MDC.get("requestId")));

        assertThat(inside.get()).isEqualTo("bff-1234-abcd");
        assertThat(response.getHeader("X-Request-Id")).isEqualTo("bff-1234-abcd");
        assertThat(MDC.get("requestId")).isNull();
    }

    // AC-17: anything else (e.g. injection attempts) is replaced by a UUID
    @Test
    void doFilter_invalidHeader_replacedByUuid() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/me");
        request.addHeader("X-Request-Id", "owner@example.tn\nforged");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (req, res) -> {});

        assertThat(response.getHeader("X-Request-Id")).matches("^[0-9a-f-]{36}$");
    }
}
