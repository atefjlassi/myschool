package com.myschool.student.internal.service;

import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilyGuardian;
import com.myschool.student.FamilySearchPage;
import com.myschool.student.GuardianRelationship;
import com.myschool.student.PeopleSearchResult;
import com.myschool.student.PersonNames;
import com.myschool.student.RunningEnrollment;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * What the payments need to know about families (F-105, ADR-0014 1b (h)): names, matricules, enrollments. A phone is
 * read in {@link #primaryPhones} only, for the families the caller may open. Plain SQL: every statement filters {@code tenant_id} itself, besides RLS, and sees what another
 * transaction has just committed (the persistence context would not). Search terms are never logged.
 */
@Component
@RequiredArgsConstructor
class PayerDirectory {

    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    private static final String CHILD = "SELECT s.id, s.family_id, s.establishment_id, s.matricule, s.last_name_fr,"
            + " s.first_name_fr, s.last_name_ar, s.first_name_ar FROM student s WHERE s.tenant_id = :tenantId";
    private static final String CHILD_ORDER = " ORDER BY upper(s.matricule) COLLATE \"C\", s.id";

    private final JdbcClient jdbcClient;
    private final StudentAccess access;
    private final TenantContext tenantContext;

    List<FamilyChild> childrenOf(Collection<UUID> familyIds) {
        return children(" AND s.family_id = ANY (:ids)", familyIds);
    }

    List<FamilyChild> children(Collection<UUID> studentIds) {
        return children(" AND s.id = ANY (:ids)", studentIds);
    }

    private List<FamilyChild> children(String condition, Collection<UUID> ids) {
        return ids.isEmpty()
                ? List.of()
                : jdbcClient
                        .sql(CHILD + condition + CHILD_ORDER)
                        .param("tenantId", tenantContext.requireTenant())
                        .param("ids", array(ids))
                        .query((rs, n) -> child(rs))
                        .list();
    }

    List<FamilyGuardian> guardiansOf(Collection<UUID> familyIds) {
        return familyIds.isEmpty()
                ? List.of()
                : jdbcClient
                        .sql(
                                "SELECT g.id, g.family_id, g.last_name_fr, g.first_name_fr, g.last_name_ar, g.first_name_ar,"
                                        + " g.relationship, g.is_primary FROM guardian g WHERE g.tenant_id = :tenantId"
                                        + " AND g.family_id = ANY (:ids) ORDER BY g.is_primary DESC, g.created_at, g.id")
                        .param("tenantId", tenantContext.requireTenant())
                        .param("ids", array(familyIds))
                        .query((rs, n) -> new FamilyGuardian(
                                rs.getObject("id", UUID.class),
                                rs.getObject("family_id", UUID.class),
                                names(rs),
                                GuardianRelationship.valueOf(rs.getString("relationship")),
                                rs.getBoolean("is_primary")))
                        .list();
    }

    /** By family. The check is here, so that no other module can forget it (F-106 AC-8). */
    Map<UUID, String> primaryPhones(Collection<UUID> familyIds) {
        Map<UUID, String> phones = new HashMap<>();
        Set<UUID> visible = visibleFamilies(familyIds);
        if (!visible.isEmpty()) {
            jdbcClient
                    .sql("SELECT g.family_id, g.phone FROM guardian g WHERE g.tenant_id = :tenantId"
                            + " AND g.family_id = ANY (:ids) AND g.is_primary AND g.phone IS NOT NULL")
                    .param("tenantId", tenantContext.requireTenant())
                    .param("ids", array(visible))
                    .query(rs -> {
                        phones.put(rs.getObject("family_id", UUID.class), rs.getString("phone"));
                    });
        }
        return phones;
    }

    Set<UUID> archived(Collection<UUID> studentIds) {
        return studentIds.isEmpty()
                ? Set.of()
                : new HashSet<>(jdbcClient
                        .sql("SELECT s.id FROM student s WHERE s.tenant_id = :tenantId AND s.id = ANY (:ids)"
                                + " AND s.status = 'ARCHIVED'")
                        .param("tenantId", tenantContext.requireTenant())
                        .param("ids", array(studentIds))
                        .query(UUID.class)
                        .list());
    }

    List<RunningEnrollment> runningEnrollments(Collection<UUID> studentIds) {
        return studentIds.isEmpty()
                ? List.of()
                : jdbcClient
                        .sql("SELECT e.student_id, e.establishment_id, e.academic_year_id FROM enrollment e"
                                + " WHERE e.tenant_id = :tenantId AND e.student_id = ANY (:ids) AND e.ended_on IS NULL")
                        .param("tenantId", tenantContext.requireTenant())
                        .param("ids", array(studentIds))
                        .query((rs, n) -> new RunningEnrollment(
                                rs.getObject("student_id", UUID.class),
                                rs.getObject("establishment_id", UUID.class),
                                rs.getObject("academic_year_id", UUID.class)))
                        .list();
    }

    Set<UUID> visibleFamilies(Collection<UUID> familyIds) {
        EstablishmentScope scope = access.readScope();
        if (familyIds.isEmpty()
                || scope instanceof EstablishmentScope.Only only
                        && only.establishmentIds().isEmpty()) {
            return Set.of();
        }
        String sql = "SELECT f.id FROM family f WHERE f.tenant_id = :tenantId AND f.id = ANY (:ids)";
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tenantId", tenantContext.requireTenant());
        params.put("ids", array(familyIds));
        if (scope instanceof EstablishmentScope.Only only) {
            sql += " AND EXISTS (SELECT 1 FROM student s WHERE s.tenant_id = f.tenant_id AND s.family_id = f.id"
                    + " AND s.establishment_id = ANY (:scope))";
            params.put("scope", array(only.establishmentIds()));
        }
        return new HashSet<>(
                jdbcClient.sql(sql).params(params).query(UUID.class).list());
    }

    FamilySearchPage searchFamilies(
            String q,
            UUID establishmentId,
            Collection<UUID> studentIds,
            Collection<UUID> familyIds,
            int page,
            int size) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tenantId", tenantContext.requireTenant());
        params.put("establishmentId", establishmentId);
        params.put("students", array(studentIds));
        params.put("families", array(familyIds));
        String here = " FROM student s WHERE s.tenant_id = f.tenant_id AND s.family_id = f.id"
                + " AND (s.establishment_id = :establishmentId OR s.id = ANY (:students))";
        String guardian = StudentSearchService.tokenConditions("q.search_text", q, params);
        String where = " WHERE f.tenant_id = :tenantId AND (f.id = ANY (:families) OR EXISTS (SELECT 1" + here + "))"
                + " AND (EXISTS (SELECT 1" + here + " AND (" + student(q, params) + "))"
                + (guardian == null
                        ? ""
                        : " OR EXISTS (SELECT 1 FROM guardian q WHERE q.tenant_id = f.tenant_id"
                                + " AND q.family_id = f.id AND " + guardian + ")")
                + ")";
        long total = jdbcClient
                .sql("SELECT count(*) FROM family f" + where)
                .params(params)
                .query(Long.class)
                .single();
        List<UUID> found = total == 0
                ? List.of()
                : jdbcClient
                        .sql("SELECT f.id FROM family f LEFT JOIN guardian g ON g.tenant_id = f.tenant_id"
                                + " AND g.family_id = f.id AND g.is_primary" + where
                                + " ORDER BY coalesce(g.sort_key_fr, g.sort_key_ar) COLLATE \"C\" NULLS LAST, f.id"
                                + " LIMIT :limit OFFSET :offset")
                        .params(params)
                        .param("limit", size)
                        .param("offset", (long) page * size)
                        .query(UUID.class)
                        .list();
        return new FamilySearchPage(found, total);
    }

    PeopleSearchResult searchPeople(String q) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("tenantId", tenantContext.requireTenant());
        String condition = student(q, params);
        List<FamilyChild> students = jdbcClient
                .sql(CHILD + " AND (" + condition + ")")
                .params(params)
                .query((rs, n) -> child(rs))
                .list();
        params.clear();
        params.put("tenantId", tenantContext.requireTenant());
        String guardian = StudentSearchService.tokenConditions("q.search_text", q, params);
        List<UUID> families = guardian == null
                ? new ArrayList<>()
                : jdbcClient
                        .sql("SELECT DISTINCT q.family_id FROM guardian q WHERE q.tenant_id = :tenantId AND "
                                + guardian)
                        .params(params)
                        .query(UUID.class)
                        .list();
        return new PeopleSearchResult(Set.copyOf(families), students);
    }

    /** Matricule prefix, or every word of {@code q} at the beginning of a word of the names, on {@code student s}. */
    private static String student(String q, Map<String, Object> params) {
        params.put(
                "matriculePrefix",
                StudentSearchService.escape(WHITESPACE.matcher(q).replaceAll("").toUpperCase(Locale.ROOT)) + "%");
        String names = StudentSearchService.tokenConditions("s.search_text", q, params);
        return "upper(s.matricule) LIKE :matriculePrefix ESCAPE '\\'" + (names == null ? "" : " OR " + names);
    }

    private static FamilyChild child(ResultSet rs) throws SQLException {
        return new FamilyChild(
                rs.getObject("id", UUID.class),
                rs.getObject("family_id", UUID.class),
                rs.getObject("establishment_id", UUID.class),
                rs.getString("matricule"),
                names(rs));
    }

    private static PersonNames names(ResultSet rs) throws SQLException {
        return new PersonNames(
                text(rs, "last_name_fr"),
                text(rs, "first_name_fr"),
                text(rs, "last_name_ar"),
                text(rs, "first_name_ar"));
    }

    private static @Nullable String text(ResultSet rs, String column) throws SQLException {
        return rs.getString(column);
    }

    private static UUID[] array(Collection<UUID> ids) {
        return ids.toArray(UUID[]::new);
    }
}
