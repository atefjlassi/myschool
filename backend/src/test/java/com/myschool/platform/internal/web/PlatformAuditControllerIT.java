package com.myschool.platform.internal.web;

import static com.myschool.testsupport.ProblemAssertions.assertProblem;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_FR;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.PLATFORM_ADMIN;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.Json;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-004 AC-21: platform audit page, newest first, filters, paging; platform admins only. */
@TenantIsolationTest
@RequiredArgsConstructor
class PlatformAuditControllerIT {

    private static final String BASE = "/api/v1/platform/audit-events";
    private static final Instant T1 = Instant.parse("2026-12-01T10:00:00Z");
    private static final Instant T2 = Instant.parse("2026-12-02T10:00:00Z");
    private static final Instant T3 = Instant.parse("2026-12-03T10:00:00Z");

    private final TenantFixture fixture;
    private final MockMvcTester mvc;

    private UUID createdA;
    private UUID deniedTargetingA;
    private UUID statusB;

    @BeforeEach
    void setUp() {
        fixture.reset();
        createdA = insert(T1, ORG_A, "organization.created", "ORGANIZATION", ORG_A, "ok", null);
        // a denied attempt whose tenant is unknown but whose target is organization A
        deniedTargetingA = insert(T2, null, "organization.updated", "ORGANIZATION", ORG_A, "denied", "auth.forbidden");
        statusB = insert(T3, ORG_B, "organization.statusChanged", "ORGANIZATION", ORG_B, "ok", null);
    }

    // AC-21: newest first; the page's own platform.access "started" row is the newest
    @Test
    void list_unfiltered_newestFirst() {
        JsonNode body = Json.body(list(""));

        List<String> actions = values(body, "action");
        assertThat(actions.getFirst()).isEqualTo("platform.access");
        assertThat(body.get("content").get(0).get("reason").asString())
                .isEqualTo("platform console: list audit events");
        assertThat(ids(body)).containsSubsequence(statusB.toString(), deniedTargetingA.toString(), createdA.toString());
    }

    // AC-21: organization filter = tenant_id or target ORGANIZATION; organization name resolved
    @Test
    void list_organizationFilter_includesTargetMatchesWithNullTenant() {
        JsonNode body = Json.body(list("?organizationId=" + ORG_A));

        assertThat(ids(body)).containsExactly(deniedTargetingA.toString(), createdA.toString());
        assertThat(body.get("content").get(1).get("organizationName").asString())
                .isEqualTo(ORG_A_NAME_FR);
        assertThat(body.get("content").get(0).get("organizationId").isNull()).isTrue();
        assertThat(body.get("content").get(0).get("errorCode").asString()).isEqualTo("auth.forbidden");
    }

    // AC-21: action filter (exact)
    @Test
    void list_actionFilter_exactMatch() {
        assertThat(ids(Json.body(list("?action=organization.statusChanged")))).containsExactly(statusB.toString());
    }

    // AC-21: from inclusive, to exclusive
    @Test
    void list_dateRange_fromInclusiveToExclusive() {
        assertThat(ids(Json.body(list("?from=" + T1 + "&to=" + T3))))
                .containsExactly(deniedTargetingA.toString(), createdA.toString());
        assertThat(ids(Json.body(list("?from=" + T2 + "&to=" + T2)))).isEmpty();
    }

    // AC-21: paging
    @Test
    void list_paging_metadata() {
        JsonNode body = Json.body(list("?action=organization.created&size=1&page=0"));

        assertThat(body.get("page").get("totalElements").asLong()).isEqualTo(1);
        assertThat(body.get("page").get("size").asInt()).isEqualTo(1);
        assertThat(body.get("content").size()).isEqualTo(1);
    }

    // AC-21: tenant users cannot read platform audit events
    @Test
    void list_tenantOwner_403() {
        assertProblem(
                mvc.get()
                        .uri(BASE)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A))
                        .exchange(),
                HttpStatus.FORBIDDEN,
                "auth.forbidden");
    }

    // AC-21: invalid action code -> 400
    @Test
    void list_invalidAction_400() {
        assertProblem(list("?action=DROP%20TABLE"), HttpStatus.BAD_REQUEST, "request.invalid");
    }

    private MvcTestResult list(String query) {
        return mvc.get()
                .uri(BASE + query)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(PLATFORM_ADMIN, null))
                .exchange();
    }

    private UUID insert(
            Instant at, UUID tenant, String action, String targetType, UUID target, String outcome, String code) {
        UUID id = UUID.randomUUID();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO audit_event (id, occurred_at, actor_type, actor_user_id, platform_scope, tenant_id,"
                        + " action, target_type, target_id, outcome, error_code)"
                        + " VALUES (?, ?, 'USER', ?, true, ?, ?, ?, ?, ?, ?)")
                .params(id, Timestamp.from(at), PLATFORM_ADMIN.id(), tenant, action, targetType, target, outcome, code)
                .update());
        return id;
    }

    private static List<String> ids(JsonNode body) {
        return values(body, "id");
    }

    private static List<String> values(JsonNode body, String field) {
        List<String> values = new ArrayList<>();
        body.get("content").forEach(item -> values.add(item.get(field).asString()));
        return values;
    }
}
