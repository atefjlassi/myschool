package com.myschool.testsupport;

import com.myschool.testsupport.TenantFixture.TestUser;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;

/** F-102 API calls and request bodies (invented names and phones only). */
public final class StudentCalls {

    public static final String STUDENTS = "/api/v1/students";
    public static final String FAMILIES = "/api/v1/families";
    public static final String LOOKUPS = "/api/v1/family-lookups";
    public static final String NUMBERING = "/api/v1/student-numbering";

    private final ApiCalls api;

    public StudentCalls(MockMvcTester mvc, TenantFixture fixture) {
        this.api = new ApiCalls(mvc, fixture);
    }

    public ApiCalls api() {
        return api;
    }

    public static String student(UUID id) {
        return STUDENTS + "/" + id;
    }

    public static String family(UUID id) {
        return FAMILIES + "/" + id;
    }

    public static String guardians(UUID familyId) {
        return family(familyId) + "/guardians";
    }

    public static String guardian(UUID familyId, UUID guardianId) {
        return guardians(familyId) + "/" + guardianId;
    }

    /** A guardian input (FR names only). */
    public static Map<String, Object> guardianInput(String lastFr, String firstFr, String phone, boolean primary) {
        Map<String, Object> guardian = new LinkedHashMap<>();
        guardian.put("lastNameFr", lastFr);
        guardian.put("firstNameFr", firstFr);
        guardian.put("relationship", "MOTHER");
        guardian.put("phone", phone);
        guardian.put("primary", primary);
        return guardian;
    }

    /** A student input with both scripts and a birth date. */
    public static Map<String, Object> studentInput(
            String lastFr, String firstFr, String lastAr, String firstAr, String birthDate, UUID establishmentId) {
        Map<String, Object> student = new LinkedHashMap<>();
        student.put("lastNameFr", lastFr);
        student.put("firstNameFr", firstFr);
        student.put("lastNameAr", lastAr);
        student.put("firstNameAr", firstAr);
        student.put("birthDate", birthDate);
        student.put("gender", "MALE");
        student.put("establishmentId", establishmentId.toString());
        return student;
    }

    public static Map<String, Object> registration(List<Map<String, Object>> guardians, Map<String, Object> student) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("guardians", new ArrayList<>(guardians));
        body.put("student", student);
        return body;
    }

    /** A registration with one primary guardian. */
    public static Map<String, Object> registration(String phone, Map<String, Object> student) {
        return registration(List.of(guardianInput("Testeur", "Mère", phone, true)), student);
    }

    public MvcTestResult register(Map<String, Object> body, TestUser user, UUID tenant) {
        return api.post(FAMILIES, body, user, tenant);
    }

    /** Registers (expects 201) and returns {@code StudentCreated}. */
    public JsonNode registered(Map<String, Object> body, TestUser user, UUID tenant) {
        MvcTestResult result = register(body, user, tenant);
        if (result.getResponse().getStatus() != 201) {
            throw new AssertionError(
                    "Registration failed: " + result.getResponse().getStatus() + " " + Json.body(result));
        }
        return Json.body(result);
    }

    /** Registers a simple family with a student in {@code establishmentId}; returns {@code StudentCreated}. */
    public JsonNode registerSimple(
            String lastFr, String firstFr, String phone, UUID establishmentId, TestUser user, UUID tenant) {
        Map<String, Object> student = new LinkedHashMap<>();
        student.put("lastNameFr", lastFr);
        student.put("firstNameFr", firstFr);
        student.put("establishmentId", establishmentId.toString());
        return registered(registration(phone, student), user, tenant);
    }

    public JsonNode get(String uri, TestUser user, UUID tenant) {
        return Json.body(api.get(uri, user, tenant));
    }

    /** {@code errors[]} of a problem as {@code "field:code"} strings. */
    public static List<String> errors(MvcTestResult result) {
        List<String> errors = new ArrayList<>();
        JsonNode node = Json.body(result).get("errors");
        if (node != null) {
            node.forEach(error -> errors.add(
                    error.get("field").asString() + ":" + error.get("code").asString()));
        }
        return errors;
    }

    public static UUID id(JsonNode node, String field) {
        return UUID.fromString(node.get(field).asString());
    }
}
