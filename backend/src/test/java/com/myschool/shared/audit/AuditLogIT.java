package com.myschool.shared.audit;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** F-004 AC-17: audit columns, actor types and the request id. */
@TenantIsolationTest
@RequiredArgsConstructor
class AuditLogIT {

    private final TenantFixture fixture;
    private final MockMvcTester mvc;
    private final AuditLog auditLog;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    // AC-17: every row of a console action carries the request id of the call and the admin as actor
    @Test
    void consoleAction_requestIdHeader_onEveryRow() {
        assertThat(mvc.post()
                        .uri("/api/v1/platform/organizations/" + ORG_A + "/status")
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(PLATFORM_ADMIN, null))
                        .header("X-Request-Id", "it-request-0001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(Json.write(Map.of("status", "SUSPENDED", "version", 0))))
                .hasStatus(HttpStatus.OK)
                .hasHeader("X-Request-Id", "it-request-0001");

        List<Map<String, Object>> rows = fixture.auditRows();
        assertThat(rows).hasSize(3);
        assertThat(rows)
                .allSatisfy(row -> assertThat(row)
                        .containsEntry("request_id", "it-request-0001")
                        .containsEntry("actor_type", "USER")
                        .containsEntry("actor_user_id", PLATFORM_ADMIN.id())
                        .containsEntry("platform_scope", true));
        assertThat(rows.get(1).get("occurred_at")).isNotNull();
    }

    // AC-17: no user and an anonymous web request -> ANONYMOUS; no user at all -> SYSTEM
    @Test
    void recordIndependently_withoutUser_anonymousOrSystem() {
        SecurityContextHolder.getContext()
                .setAuthentication(new AnonymousAuthenticationToken(
                        "key", "anonymousUser", AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS")));
        auditLog.recordIndependently(
                AuditEntry.builder("invitation.accountRequested").build());
        SecurityContextHolder.clearContext();
        auditLog.recordIndependently(AuditEntry.builder("invitation.emailFailed")
                .outcome(AuditOutcome.ERROR)
                .build());

        assertThat(fixture.auditRows("invitation.accountRequested").getFirst())
                .containsEntry("actor_type", "ANONYMOUS")
                .containsEntry("actor_user_id", null)
                .containsEntry("platform_scope", false);
        assertThat(fixture.auditRows("invitation.emailFailed").getFirst()).containsEntry("actor_type", "SYSTEM");
    }
}
