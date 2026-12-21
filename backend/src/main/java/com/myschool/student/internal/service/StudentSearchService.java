package com.myschool.student.internal.service;

import com.myschool.api.model.DocumentGap;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.FamilyGuardianSummary;
import com.myschool.api.model.FamilyListItem;
import com.myschool.api.model.FamilyPage;
import com.myschool.api.model.PageMetadata;
import com.myschool.api.model.PlanUsage;
import com.myschool.api.model.StudentListItem;
import com.myschool.api.model.StudentPage;
import com.myschool.api.model.StudentStatusFilter;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationPlan;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentStatus;
import com.myschool.student.internal.domain.NameNormalizer;
import com.myschool.student.internal.domain.StudentRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Student and family lists (F-102 AC-17..AC-20, design 4.5, 8). Native SQL on the tenant's rows (explicit
 * {@code tenant_id} plus RLS), the read scope in the WHERE clause, user input bound as parameters with
 * {@code %}, {@code _} and {@code \} escaped. Search terms are never logged. Writes no audit event (AC-32).
 */
@Service
@RequiredArgsConstructor
public class StudentSearchService {

    static final String DEFAULT_STUDENT_SORT = "lastNameFr,asc";
    static final String DEFAULT_FAMILY_SORT = "nameFr,asc";
    static final int MIN_PHONE_DIGITS = 4;

    private static final Map<String, String> STUDENT_SORTS = Map.of(
            "lastNameFr", "coalesce(s.sort_key_fr, s.sort_key_ar) COLLATE \"C\"",
            "lastNameAr", "coalesce(s.sort_key_ar, s.sort_key_fr) COLLATE \"C\"",
            "matricule", "upper(s.matricule) COLLATE \"C\"",
            "createdAt", "s.created_at");
    private static final Map<String, String> FAMILY_SORTS = Map.of(
            "nameFr", "coalesce(g.sort_key_fr, g.sort_key_ar) COLLATE \"C\"",
            "nameAr", "coalesce(g.sort_key_ar, g.sort_key_fr) COLLATE \"C\"");
    private static final Pattern PHONE_SEPARATORS = Pattern.compile("[\\s.\\-+]");
    private static final Pattern DIGITS = Pattern.compile("^[0-9]+$");
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    private final JdbcClient jdbcClient;
    private final StudentAccess access;
    private final StudentViews views;
    private final StudentRepository studentRepository;
    private final OrganizationApi organizationApi;
    private final TenantContext tenantContext;
    private final Transactions transactions;

    public StudentPage listStudents(
            @Nullable String q,
            @Nullable StudentStatusFilter status,
            @Nullable UUID establishment,
            int page,
            int size,
            @Nullable String sort) {
        String order = order(sort == null ? DEFAULT_STUDENT_SORT : sort, STUDENT_SORTS, "s.id");
        EstablishmentScope scope = access.readScope();
        return transactions.readOnly(() -> {
            UUID tenantId = tenantContext.requireTenant();
            StringBuilder where = new StringBuilder(" WHERE s.tenant_id = :tenantId");
            Map<String, Object> params = new LinkedHashMap<>();
            params.put("tenantId", tenantId);
            boolean none = false;
            if (scope instanceof EstablishmentScope.Only only) {
                if (only.establishmentIds().isEmpty()) {
                    none = true;
                } else {
                    where.append(" AND s.establishment_id IN (:scope)");
                    params.put("scope", only.establishmentIds());
                }
            }
            if (establishment != null) {
                where.append(" AND s.establishment_id = :establishment");
                params.put("establishment", establishment);
            }
            StudentStatusFilter filter = status == null ? StudentStatusFilter.ACTIVE : status;
            if (filter != StudentStatusFilter.ALL) {
                where.append(" AND s.status = :status");
                params.put("status", filter.getValue());
            }
            if (q != null && !q.isBlank()) {
                where.append(" AND (").append(studentSearch(q, params)).append(')');
            }
            StudentPage result = new StudentPage().content(List.of());
            long total = 0;
            if (!none) {
                total = jdbcClient
                        .sql("SELECT count(*) FROM student s" + where)
                        .params(params)
                        .query(Long.class)
                        .single();
                Map<UUID, EstablishmentRef> refs = views.establishments();
                result.content(jdbcClient
                        .sql("SELECT s.id, s.matricule, s.last_name_fr, s.first_name_fr, s.last_name_ar,"
                                + " s.first_name_ar, s.status, s.establishment_id, s.birth_date, s.gender,"
                                + " (SELECT g.phone FROM guardian g WHERE g.tenant_id = s.tenant_id"
                                + " AND g.family_id = s.family_id AND g.is_primary) AS primary_phone"
                                + " FROM student s" + where + " ORDER BY " + order
                                + " LIMIT :limit OFFSET :offset")
                        .params(params)
                        .param("limit", size)
                        .param("offset", (long) page * size)
                        .query((rs, n) -> studentItem(rs, refs))
                        .list());
            }
            result.page(metadata(page, size, total));
            if (access.scope(StudentRoles.OWNER) instanceof EstablishmentScope.All) {
                result.planUsage(planUsage(tenantId));
            }
            return result;
        });
    }

    public FamilyPage listFamilies(@Nullable String q, int page, int size, @Nullable String sort) {
        String order = order(sort == null ? DEFAULT_FAMILY_SORT : sort, FAMILY_SORTS, "f.id");
        EstablishmentScope scope = access.readScope();
        return transactions.readOnly(() -> {
            StringBuilder where = new StringBuilder(" WHERE f.tenant_id = :tenantId");
            Map<String, Object> params = new LinkedHashMap<>();
            params.put("tenantId", tenantContext.requireTenant());
            if (scope instanceof EstablishmentScope.Only only) {
                if (only.establishmentIds().isEmpty()) {
                    return new FamilyPage().content(List.of()).page(metadata(page, size, 0));
                }
                where.append(" AND EXISTS (SELECT 1 FROM student s WHERE s.tenant_id = f.tenant_id"
                        + " AND s.family_id = f.id AND s.establishment_id IN (:scope))");
                params.put("scope", only.establishmentIds());
            }
            if (q != null && !q.isBlank()) {
                where.append(" AND EXISTS (SELECT 1 FROM guardian q WHERE q.tenant_id = f.tenant_id"
                                + " AND q.family_id = f.id AND (")
                        .append(familySearch(q, params))
                        .append("))");
            }
            String from = " FROM family f LEFT JOIN guardian g ON g.tenant_id = f.tenant_id"
                    + " AND g.family_id = f.id AND g.is_primary";
            long total = jdbcClient
                    .sql("SELECT count(*)" + from + where)
                    .params(params)
                    .query(Long.class)
                    .single();
            List<FamilyListItem> content = jdbcClient
                    .sql("SELECT f.id, g.last_name_fr, g.first_name_fr, g.last_name_ar, g.first_name_ar,"
                            + " g.relationship, g.phone,"
                            + " (SELECT count(*) FROM student s WHERE s.tenant_id = f.tenant_id"
                            + " AND s.family_id = f.id) AS student_count,"
                            + " (SELECT count(*) FROM student s WHERE s.tenant_id = f.tenant_id"
                            + " AND s.family_id = f.id AND s.status = 'ACTIVE') AS active_count"
                            + from + where + " ORDER BY " + order + " LIMIT :limit OFFSET :offset")
                    .params(params)
                    .param("limit", size)
                    .param("offset", (long) page * size)
                    .query((rs, n) -> familyItem(rs))
                    .list();
            return new FamilyPage().content(content).page(metadata(page, size, total));
        });
    }

    // ------------------------------------------------------------------------------------ search

    /** Design 4.5: matricule prefix, guardian phone digits (≥ 4) or every name token as a word prefix. */
    static String studentSearch(String q, Map<String, Object> params) {
        List<String> conditions = new ArrayList<>();
        params.put(
                "matriculePrefix", escape(WHITESPACE.matcher(q).replaceAll("").toUpperCase(Locale.ROOT)) + "%");
        conditions.add("upper(s.matricule) LIKE :matriculePrefix ESCAPE '\\'");
        String digits = PHONE_SEPARATORS.matcher(q).replaceAll("");
        if (DIGITS.matcher(digits).matches()) {
            if (digits.length() >= MIN_PHONE_DIGITS) {
                params.put("phoneDigits", "%" + escape(digits) + "%");
                conditions.add("EXISTS (SELECT 1 FROM guardian g WHERE g.tenant_id = s.tenant_id"
                        + " AND g.family_id = s.family_id AND g.phone LIKE :phoneDigits ESCAPE '\\')");
            }
        } else {
            String tokens = tokenConditions("s.search_text", q, params);
            if (tokens != null) {
                conditions.add(tokens);
            }
        }
        return String.join(" OR ", conditions);
    }

    /** AC-20: guardian name tokens, or guardian phone digits (≥ 4), on guardian alias {@code q}. */
    static String familySearch(String q, Map<String, Object> params) {
        String digits = PHONE_SEPARATORS.matcher(q).replaceAll("");
        if (DIGITS.matcher(digits).matches() && digits.length() >= MIN_PHONE_DIGITS) {
            params.put("phoneDigits", "%" + escape(digits) + "%");
            return "q.phone LIKE :phoneDigits ESCAPE '\\'";
        }
        String tokens = tokenConditions("q.search_text", q, params);
        return tokens == null ? "FALSE" : tokens;
    }

    private static @Nullable String tokenConditions(String column, String q, Map<String, Object> params) {
        List<String> tokens = NameNormalizer.searchTokens(q);
        if (tokens.isEmpty()) {
            return null;
        }
        List<String> conditions = new ArrayList<>();
        for (int i = 0; i < tokens.size(); i++) {
            params.put("token" + i, "% " + escape(tokens.get(i)) + "%");
            conditions.add(column + " LIKE :token" + i + " ESCAPE '\\'");
        }
        return "(" + String.join(" AND ", conditions) + ")";
    }

    /** {@code \}, {@code %} and {@code _} taken literally in LIKE (F-004 rule). */
    static String escape(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    static String order(String sort, Map<String, String> fields, String tieBreaker) {
        String[] parts = sort.split(",");
        String expression = parts.length == 2 ? fields.get(parts[0]) : null;
        if (expression == null || !(parts[1].equals("asc") || parts[1].equals("desc"))) {
            throw new FieldValidationException("sort", ProblemCodes.VALIDATION_INVALID);
        }
        String direction = parts[1].toUpperCase(Locale.ROOT);
        return expression + " " + direction + " NULLS LAST, " + tieBreaker + " " + direction;
    }

    // ------------------------------------------------------------------------------------ rows

    private static StudentListItem studentItem(ResultSet rs, Map<UUID, EstablishmentRef> refs) throws SQLException {
        PersonNames names = names(rs);
        List<DocumentGap> gaps = StudentProjection.nameGaps(names);
        if (rs.getObject("birth_date") == null) {
            gaps.add(DocumentGap.BIRTH_DATE);
        }
        if (rs.getString("gender") == null) {
            gaps.add(DocumentGap.GENDER);
        }
        return new StudentListItem()
                .id(rs.getObject("id", UUID.class))
                .matricule(rs.getString("matricule"))
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr())
                .status(com.myschool.api.model.StudentStatus.fromValue(rs.getString("status")))
                .establishment(StudentProjection.establishment(rs.getObject("establishment_id", UUID.class), refs))
                .primaryGuardianPhone(rs.getString("primary_phone"))
                .documentGaps(gaps);
    }

    private static FamilyListItem familyItem(ResultSet rs) throws SQLException {
        PersonNames names = names(rs);
        String relationship = rs.getString("relationship");
        return new FamilyListItem()
                .id(rs.getObject("id", UUID.class))
                .primaryGuardian(new FamilyGuardianSummary()
                        .lastNameFr(names.lastNameFr())
                        .firstNameFr(names.firstNameFr())
                        .lastNameAr(names.lastNameAr())
                        .firstNameAr(names.firstNameAr())
                        .relationship(
                                relationship == null
                                        ? null
                                        : com.myschool.api.model.GuardianRelationship.fromValue(relationship))
                        .phone(rs.getString("phone")))
                .studentCount(rs.getInt("student_count"))
                .activeStudentCount(rs.getInt("active_count"));
    }

    private static PersonNames names(ResultSet rs) throws SQLException {
        return new PersonNames(
                rs.getString("last_name_fr"),
                rs.getString("first_name_fr"),
                rs.getString("last_name_ar"),
                rs.getString("first_name_ar"));
    }

    /**
     * AC-36: active students against the plan limit; null (no {@code planUsage}) when the organization has no
     * plan limit, so a missing plan never reads as "exceeded".
     */
    @Nullable
    PlanUsage planUsage(UUID tenantId) {
        return organizationApi
                .findPlan(tenantId)
                .map(OrganizationPlan::maxStudents)
                .map(max -> {
                    int active = (int) studentRepository.countByStatus(StudentStatus.ACTIVE);
                    return new PlanUsage()
                            .activeStudents(active)
                            .maxStudents(max)
                            .exceeded(active > max);
                })
                .orElse(null);
    }

    static PageMetadata metadata(int page, int size, long total) {
        return new PageMetadata()
                .number(page)
                .size(size)
                .totalElements(total)
                .totalPages(size == 0 ? 0 : (int) ((total + size - 1) / size));
    }
}
