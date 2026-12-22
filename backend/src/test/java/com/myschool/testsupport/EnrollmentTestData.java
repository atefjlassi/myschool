package com.myschool.testsupport;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * F-103 school structures relative to today (a year that runs, a past one, a next one), written through the
 * fixture's owner connection, and enrollment request bodies.
 */
public final class EnrollmentTestData {

    public static final LocalDate TODAY = LocalDate.now(ZoneId.of("Africa/Tunis"));

    /** The running year started 90 days ago and ends in 180 days. */
    public static final LocalDate YEAR_START = TODAY.minusDays(90);

    private final TenantFixture fixture;

    public EnrollmentTestData(TenantFixture fixture) {
        this.fixture = fixture;
    }

    public UUID runningYear(UUID tenantId, UUID establishmentId) {
        return year(tenantId, establishmentId, YEAR_START, TODAY.plusDays(180));
    }

    public UUID pastYear(UUID tenantId, UUID establishmentId) {
        return year(tenantId, establishmentId, TODAY.minusDays(450), TODAY.minusDays(170));
    }

    public UUID nextYear(UUID tenantId, UUID establishmentId) {
        return year(tenantId, establishmentId, TODAY.plusDays(250), TODAY.plusDays(530));
    }

    private UUID year(UUID tenantId, UUID establishmentId, LocalDate start, LocalDate end) {
        UUID id = UUID.randomUUID();
        String label = start.getYear() + "-" + (start.getYear() + 1);
        update(
                "INSERT INTO academic_year (id, tenant_id, establishment_id, label, start_date, end_date)"
                        + " VALUES (?, ?, ?, ?, ?, ?)",
                id,
                tenantId,
                establishmentId,
                label,
                start,
                end);
        return id;
    }

    public UUID level(UUID tenantId, UUID establishmentId, UUID yearId, String catalogLevelId, String shortCode) {
        UUID id = UUID.randomUUID();
        update(
                "INSERT INTO offered_level (id, tenant_id, establishment_id, academic_year_id, catalog_level_id,"
                        + " catalog_version, label_fr, label_ar, short_code, sort_order)"
                        + " VALUES (?, ?, ?, ?, ?::uuid, 1, ?, 'مستوى', ?, ?)",
                id,
                tenantId,
                establishmentId,
                yearId,
                catalogLevelId,
                "Niveau " + shortCode,
                shortCode,
                shortCode.hashCode() % 1000);
        return id;
    }

    public UUID schoolClass(
            UUID tenantId, UUID establishmentId, UUID yearId, UUID levelId, String name, @Nullable Integer capacity) {
        UUID id = UUID.randomUUID();
        update(
                "INSERT INTO school_class (id, tenant_id, establishment_id, academic_year_id, offered_level_id, name,"
                        + " capacity) VALUES (?, ?, ?, ?, ?, ?, ?::smallint)",
                id,
                tenantId,
                establishmentId,
                yearId,
                levelId,
                name,
                capacity);
        return id;
    }

    /** An enrollment with one open placement since {@code from}; returns its id. */
    public UUID enrolled(
            UUID tenantId,
            UUID studentId,
            UUID establishmentId,
            UUID yearId,
            UUID levelId,
            @Nullable UUID classId,
            LocalDate from) {
        UUID id = UUID.randomUUID();
        update(
                "INSERT INTO enrollment (id, tenant_id, student_id, establishment_id, academic_year_id, enrolled_on)"
                        + " VALUES (?, ?, ?, ?, ?, ?)",
                id,
                tenantId,
                studentId,
                establishmentId,
                yearId,
                from);
        update(
                "INSERT INTO enrollment_placement (tenant_id, enrollment_id, academic_year_id, offered_level_id,"
                        + " school_class_id, from_date) VALUES (?, ?, ?, ?, ?, ?)",
                tenantId,
                id,
                yearId,
                levelId,
                classId,
                from);
        return id;
    }

    public void update(String sql, Object... params) {
        fixture.asOwner(() -> {
            fixture.owner().sql(sql).params(java.util.Arrays.asList(params)).update();
            return null;
        });
    }

    public long count(String sql, Object... params) {
        return fixture.asOwner(() -> fixture.owner()
                .sql(sql)
                .params(java.util.Arrays.asList(params))
                .query(Long.class)
                .single());
    }

    // ------------------------------------------------------------------------- paths and bodies

    public static String enrollments(UUID studentId) {
        return StudentCalls.student(studentId) + "/enrollments";
    }

    public static String enrollment(UUID studentId, UUID enrollmentId) {
        return enrollments(studentId) + "/" + enrollmentId;
    }

    public static String placements(UUID studentId, UUID enrollmentId) {
        return enrollment(studentId, enrollmentId) + "/placements";
    }

    public static String overview(UUID establishmentId, UUID yearId) {
        return ApiCalls.year(establishmentId, yearId) + "/class-overview";
    }

    public static String classStudents(UUID establishmentId, UUID yearId, UUID classId) {
        return ApiCalls.classes(establishmentId, yearId) + "/" + classId + "/students";
    }

    /** Body with {@code offeredLevelId} and an optional {@code schoolClassId}, open to more fields. */
    public static Map<String, Object> place(UUID levelId, @Nullable UUID classId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("offeredLevelId", levelId);
        body.put("schoolClassId", classId);
        return body;
    }

    public static Map<String, Object> with(Map<String, Object> body, String key, Object value) {
        Map<String, Object> copy = new LinkedHashMap<>(body);
        copy.put(key, value);
        return copy;
    }
}
