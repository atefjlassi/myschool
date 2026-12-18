package com.myschool.testsupport;

import com.myschool.testsupport.TenantFixture.TestUser;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** JSON calls as a fixture user, and request bodies of the F-101 endpoints. */
public final class ApiCalls {

    public static final String ESTABLISHMENTS = "/api/v1/establishments";

    private final MockMvcTester mvc;
    private final TenantFixture fixture;

    public ApiCalls(MockMvcTester mvc, TenantFixture fixture) {
        this.mvc = mvc;
        this.fixture = fixture;
    }

    public MvcTestResult get(String uri, TestUser user, UUID tenant) {
        return mvc.get()
                .uri(uri)
                .header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant))
                .exchange();
    }

    public MvcTestResult send(HttpMethod method, String uri, Object body, TestUser user, UUID tenant) {
        var request = mvc.method(method).uri(uri).header(HttpHeaders.AUTHORIZATION, fixture.bearer(user, tenant));
        if (body != null) {
            request = request.contentType(MediaType.APPLICATION_JSON)
                    .content(body instanceof String text ? text : Json.write(body));
        }
        return request.exchange();
    }

    public MvcTestResult post(String uri, Object body, TestUser user, UUID tenant) {
        return send(HttpMethod.POST, uri, body, user, tenant);
    }

    public MvcTestResult put(String uri, Object body, TestUser user, UUID tenant) {
        return send(HttpMethod.PUT, uri, body, user, tenant);
    }

    public MvcTestResult patch(String uri, Object body, TestUser user, UUID tenant) {
        return send(HttpMethod.PATCH, uri, body, user, tenant);
    }

    public MvcTestResult delete(String uri, TestUser user, UUID tenant) {
        return send(HttpMethod.DELETE, uri, null, user, tenant);
    }

    /** POST + body as JSON, asserting nothing. */
    public JsonNode postJson(String uri, Object body, TestUser user, UUID tenant) {
        return Json.body(post(uri, body, user, tenant));
    }

    // ------------------------------------------------------------------------------- paths

    public static String establishment(UUID establishmentId) {
        return ESTABLISHMENTS + "/" + establishmentId;
    }

    public static String years(UUID establishmentId) {
        return establishment(establishmentId) + "/academic-years";
    }

    public static String year(UUID establishmentId, UUID yearId) {
        return years(establishmentId) + "/" + yearId;
    }

    public static String offeredLevels(UUID establishmentId, UUID yearId) {
        return year(establishmentId, yearId) + "/offered-levels";
    }

    public static String classes(UUID establishmentId, UUID yearId) {
        return year(establishmentId, yearId) + "/school-classes";
    }

    public static String services(UUID establishmentId) {
        return establishment(establishmentId) + "/school-services";
    }

    // ------------------------------------------------------------------------------- bodies

    /** A valid 2026-2027 year: 15/09 to 30/06, three trimesters with gaps. */
    public static Map<String, Object> yearBody(String label) {
        int first = Integer.parseInt(label.substring(0, 4));
        int second = first + 1;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("label", label);
        body.put("startDate", first + "-09-15");
        body.put("endDate", second + "-06-30");
        body.put(
                "terms",
                List.of(
                        term(1, first + "-09-15", first + "-12-19"),
                        term(2, second + "-01-04", second + "-03-13"),
                        term(3, second + "-03-29", second + "-06-30")));
        return body;
    }

    public static Map<String, Object> term(int ordinal, String start, String end) {
        Map<String, Object> term = new LinkedHashMap<>();
        term.put("ordinal", ordinal);
        term.put("startDate", start);
        term.put("endDate", end);
        return term;
    }

    public static Map<String, Object> selection(Object... levels) {
        return Map.of("levels", List.of(levels));
    }

    public static Map<String, Object> level(String catalogLevelId, String... sectionIds) {
        return Map.of("catalogLevelId", catalogLevelId, "catalogSectionIds", List.of(sectionIds));
    }

    public static Map<String, Object> newClass(String offeredLevelId, String name) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("offeredLevelId", offeredLevelId);
        item.put("name", name);
        return item;
    }
}
