package com.myschool.student.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.DocumentGap;
import com.myschool.api.model.EnrollmentFilter;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.FamilyGuardianSummary;
import com.myschool.api.model.FamilyListCounts;
import com.myschool.api.model.FamilyListFilter;
import com.myschool.api.model.FamilyListItem;
import com.myschool.api.model.FamilyListStudent;
import com.myschool.api.model.FamilyPage;
import com.myschool.api.model.Gender;
import com.myschool.api.model.PageMetadata;
import com.myschool.api.model.PlanUsage;
import com.myschool.api.model.StudentListCounts;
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
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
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
 * Student and family lists with their tab counts (F-102 AC-17..AC-20b, design 4.5, 8). Native SQL on the tenant's rows (explicit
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
    /** AC-6, as {@link StudentProjection#gaps}: a name script, the birth date, the gender or
     * the main guardian's phone (F-109) is missing. */
    private static final String INCOMPLETE_STUDENT =
            "(s.last_name_fr IS NULL OR s.last_name_ar IS NULL OR s.birth_date IS NULL OR s.gender IS NULL"
                    + " OR EXISTS (SELECT 1 FROM guardian m WHERE m.tenant_id = s.tenant_id"
                    + " AND m.family_id = s.family_id AND m.is_primary AND m.phone IS NULL))";

    /** F-109: on {@code family f}. */
    private static final String PRIMARY_WITHOUT_PHONE = "EXISTS (SELECT 1 FROM guardian m WHERE"
            + " m.tenant_id = f.tenant_id AND m.family_id = f.id AND m.is_primary AND m.phone IS NULL)";

    /** Matches no row: an empty {@code IN ()} is not valid SQL. */
    private static final UUID NO_ID = new UUID(0, 0);

    private static final Pattern PHONE_SEPARATORS = Pattern.compile("[\\s.\\-+]");
    private static final Pattern DIGITS = Pattern.compile("^[0-9]+$");
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    private final JdbcClient jdbcClient;
    private final StudentAccess access;
    private final StudentViews views;
    private final StudentRules rules;
    private final EnrollmentViews enrollmentViews;
    private final AcademicStructureApi academic;
    private final StudentRepository studentRepository;
    private final OrganizationApi organizationApi;
    private final TenantContext tenantContext;
    private final Transactions transactions;

    /**
     * F-103 AC-18.
     *
     * @param academicYear year of the other criteria; null = the current year of each establishment
     * @param catalogLevel a level of the catalog, in every establishment
     * @param offeredLevel a level of one year, section included; its year is used
     */
    public record EnrollmentCriteria(
            @Nullable UUID academicYear,
            @Nullable UUID catalogLevel,
            @Nullable UUID offeredLevel,
            @Nullable UUID schoolClass,
            @Nullable EnrollmentFilter filter) {}

    public StudentPage listStudents(
            @Nullable String q,
            @Nullable StudentStatusFilter status,
            @Nullable UUID establishment,
            @Nullable Gender gender,
            @Nullable Integer ageMin,
            @Nullable Integer ageMax,
            boolean incomplete,
            EnrollmentCriteria enrollment,
            int page,
            int size,
            @Nullable String sort) {
        String order = order(sort == null ? DEFAULT_STUDENT_SORT : sort, STUDENT_SORTS, "s.id");
        if (ageMin != null && ageMax != null && ageMin > ageMax) {
            throw new FieldValidationException("ageMin", ProblemCodes.VALIDATION_INVALID);
        }
        EstablishmentScope scope = access.readScope();
        LocalDate today = rules.today();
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
            if (gender != null) {
                where.append(" AND s.gender = :gender");
                params.put("gender", gender.getValue());
            }
            if (ageMin != null) {
                where.append(" AND s.birth_date <= :bornUntil");
                params.put("bornUntil", today.minusYears(ageMin));
            }
            if (ageMax != null) {
                where.append(" AND s.birth_date > :bornAfter");
                params.put("bornAfter", today.minusYears(ageMax + 1L));
            }
            if (q != null && !q.isBlank()) {
                where.append(" AND (").append(studentSearch(q, params)).append(')');
            }
            String withoutClass = enrollmentConditions(enrollment, where, params);
            String tab = studentTab(status == null ? StudentStatusFilter.ACTIVE : status, incomplete);
            StudentPage result = new StudentPage()
                    .content(List.of())
                    .counts(new StudentListCounts()
                            .active(0L)
                            .incomplete(0L)
                            .archived(0L)
                            .all(0L)
                            .withoutClass(0L));
            long total = 0;
            if (!none) {
                total = jdbcClient
                        .sql("SELECT count(*) FILTER (WHERE s.status = 'ACTIVE') AS active,"
                                + " count(*) FILTER (WHERE s.status = 'ACTIVE' AND " + INCOMPLETE_STUDENT
                                + ") AS incomplete,"
                                + " count(*) FILTER (WHERE s.status = 'ARCHIVED') AS archived,"
                                + " count(*) AS all_students,"
                                + " count(*) FILTER (WHERE s.status = 'ACTIVE' AND " + withoutClass
                                + ") AS without_class,"
                                + " count(*) FILTER (WHERE " + tab + ") AS total FROM student s" + where)
                        .params(params)
                        .query((rs, n) -> {
                            result.counts(new StudentListCounts()
                                    .active(rs.getLong("active"))
                                    .incomplete(rs.getLong("incomplete"))
                                    .archived(rs.getLong("archived"))
                                    .all(rs.getLong("all_students"))
                                    .withoutClass(rs.getLong("without_class")));
                            return rs.getLong("total");
                        })
                        .single();
                Map<UUID, EstablishmentRef> refs = views.establishments();
                result.content(jdbcClient
                        .sql("SELECT s.id, s.matricule, s.last_name_fr, s.first_name_fr, s.last_name_ar,"
                                + " s.first_name_ar, s.status, s.establishment_id, s.family_id, s.birth_date, s.gender,"
                                + " s.created_at, g.phone AS primary_phone, g.last_name_fr AS g_last_name_fr,"
                                + " g.first_name_fr AS g_first_name_fr, g.last_name_ar AS g_last_name_ar,"
                                + " g.first_name_ar AS g_first_name_ar"
                                + " FROM student s LEFT JOIN guardian g ON g.tenant_id = s.tenant_id"
                                + " AND g.family_id = s.family_id AND g.is_primary"
                                + where + " AND " + tab + " ORDER BY " + order
                                + " LIMIT :limit OFFSET :offset")
                        .params(params)
                        .param("limit", size)
                        .param("offset", (long) page * size)
                        .query((rs, n) -> studentItem(rs, refs, today))
                        .list());
            }
            var enrollments = enrollmentViews.current(
                    result.getContent().stream().map(StudentListItem::getId).toList());
            result.getContent().forEach(item -> item.currentEnrollment(enrollments.get(item.getId())));
            result.page(metadata(page, size, total));
            if (access.scope(StudentRoles.OWNER) instanceof EstablishmentScope.All) {
                result.planUsage(planUsage(tenantId));
            }
            return result;
        });
    }

    /**
     * Adds the level, class and enrollment filters to {@code where}; returns the condition "enrolled without a
     * class" on {@code student s}. Only the student module's tables are read: the levels of a catalog level
     * come from {@link AcademicStructureApi}.
     */
    private String enrollmentConditions(EnrollmentCriteria criteria, StringBuilder where, Map<String, Object> params) {
        List<UUID> years;
        if (criteria.academicYear() != null) {
            years = List.of(criteria.academicYear());
        } else if (criteria.schoolClass() != null) {
            years = academic.findClass(criteria.schoolClass()).stream()
                    .map(ClassRef::academicYearId)
                    .toList();
        } else if (criteria.offeredLevel() != null) {
            years = academic.findOfferedLevels(List.of(criteria.offeredLevel())).stream()
                    .map(OfferedLevelRef::academicYearId)
                    .toList();
        } else {
            years = enrollmentViews.currentYears().values().stream()
                    .map(AcademicYearRef::id)
                    .toList();
        }
        params.put("years", years.isEmpty() ? List.of(NO_ID) : years);
        if (criteria.schoolClass() != null) {
            params.put("schoolClass", criteria.schoolClass());
            where.append(" AND ").append(enrolled(" AND p.school_class_id = :schoolClass"));
        }
        if (criteria.offeredLevel() != null) {
            params.put("offeredLevel", criteria.offeredLevel());
            where.append(" AND ").append(enrolled(" AND p.offered_level_id = :offeredLevel"));
        }
        if (criteria.catalogLevel() != null) {
            List<UUID> levels = years.stream()
                    .flatMap(year -> academic.offeredLevels(year).stream())
                    .filter(level -> level.catalogLevelId().equals(criteria.catalogLevel()))
                    .map(OfferedLevelRef::id)
                    .toList();
            params.put("levels", levels.isEmpty() ? List.of(NO_ID) : levels);
            where.append(" AND ").append(enrolled(" AND p.offered_level_id IN (:levels)"));
        }
        String withoutClass = enrolled(" AND p.school_class_id IS NULL");
        if (criteria.filter() == EnrollmentFilter.WITHOUT_CLASS) {
            where.append(" AND ").append(withoutClass);
        } else if (criteria.filter() == EnrollmentFilter.NOT_ENROLLED) {
            where.append(" AND NOT ").append(enrolled(""));
        }
        return withoutClass;
    }

    /** {@code condition}: constant SQL starting with AND, on the open placement {@code p} of the years. */
    private static String enrolled(String condition) {
        return "EXISTS (SELECT 1 FROM enrollment e JOIN enrollment_placement p ON p.tenant_id = e.tenant_id"
                + " AND p.enrollment_id = e.id AND p.to_date IS NULL WHERE e.tenant_id = s.tenant_id"
                + " AND e.student_id = s.id AND e.academic_year_id IN (:years) AND e.ended_on IS NULL" + condition
                + ")";
    }

    public FamilyPage listFamilies(
            @Nullable String q,
            @Nullable FamilyListFilter filter,
            @Nullable UUID establishment,
            int page,
            int size,
            @Nullable String sort) {
        String order = order(sort == null ? DEFAULT_FAMILY_SORT : sort, FAMILY_SORTS, "f.id");
        EstablishmentScope scope = access.readScope();
        return transactions.readOnly(() -> {
            StringBuilder where = new StringBuilder(" WHERE f.tenant_id = :tenantId");
            Map<String, Object> params = new LinkedHashMap<>();
            params.put("tenantId", tenantContext.requireTenant());
            // the family's students in the caller's scope: the only ones that decide what is listed (AC-28)
            String scoped = "";
            if (scope instanceof EstablishmentScope.Only only) {
                if (only.establishmentIds().isEmpty()) {
                    return new FamilyPage()
                            .content(List.of())
                            .counts(new FamilyListCounts()
                                    .withActiveStudents(0L)
                                    .incomplete(0L)
                                    .withoutActiveStudent(0L))
                            .page(metadata(page, size, 0));
                }
                scoped = " AND s.establishment_id IN (:scope)";
                params.put("scope", only.establishmentIds());
            }
            String listed = scoped;
            if (establishment != null) {
                listed = scoped + " AND s.establishment_id = :establishment";
                params.put("establishment", establishment);
            }
            if (!listed.isEmpty()) {
                where.append(" AND ").append(existsStudent(listed));
            }
            if (q != null && !q.isBlank()) {
                where.append(" AND (EXISTS (SELECT 1 FROM guardian q WHERE q.tenant_id = f.tenant_id"
                                + " AND q.family_id = f.id AND (")
                        .append(familySearch(q, params))
                        .append("))");
                String childNames = tokenConditions("s.search_text", q, params);
                if (childNames != null) {
                    where.append(" OR ").append(existsStudent(scoped + " AND " + childNames));
                }
                where.append(")");
            }
            String active = existsStudent(listed + " AND s.status = 'ACTIVE'");
            String incomplete = active + " AND (" + guardianWithout("last_name_fr") + " OR "
                    + guardianWithout("last_name_ar") + " OR " + PRIMARY_WITHOUT_PHONE + ")";
            String tab = switch (filter == null ? FamilyListFilter.ALL : filter) {
                case ALL -> "TRUE";
                case WITH_ACTIVE_STUDENTS -> active;
                case INCOMPLETE -> incomplete;
                case WITHOUT_ACTIVE_STUDENT -> "NOT " + active;
            };
            String from = " FROM family f LEFT JOIN guardian g ON g.tenant_id = f.tenant_id"
                    + " AND g.family_id = f.id AND g.is_primary";
            FamilyPage result = new FamilyPage();
            long total = jdbcClient
                    .sql("SELECT count(*) FILTER (WHERE " + active + ") AS with_active,"
                            + " count(*) FILTER (WHERE " + incomplete + ") AS incomplete,"
                            + " count(*) FILTER (WHERE NOT " + active + ") AS without_active,"
                            + " count(*) FILTER (WHERE " + tab + ") AS total FROM family f" + where)
                    .params(params)
                    .query((rs, n) -> {
                        result.counts(new FamilyListCounts()
                                .withActiveStudents(rs.getLong("with_active"))
                                .incomplete(rs.getLong("incomplete"))
                                .withoutActiveStudent(rs.getLong("without_active")));
                        return rs.getLong("total");
                    })
                    .single();
            List<FamilyListItem> content = jdbcClient
                    .sql("SELECT f.id, g.last_name_fr, g.first_name_fr, g.last_name_ar, g.first_name_ar,"
                            + " g.relationship, g.phone, "
                            + guardianWithout("last_name_fr") + " AS missing_fr, "
                            + guardianWithout("last_name_ar") + " AS missing_ar,"
                            + " (SELECT count(*) FROM student s WHERE s.tenant_id = f.tenant_id"
                            + " AND s.family_id = f.id) AS student_count,"
                            + " (SELECT count(*) FROM student s WHERE s.tenant_id = f.tenant_id"
                            + " AND s.family_id = f.id AND s.status = 'ACTIVE') AS active_count"
                            + from + where + " AND " + tab + " ORDER BY " + order + " LIMIT :limit OFFSET :offset")
                    .params(params)
                    .param("limit", size)
                    .param("offset", (long) page * size)
                    .query((rs, n) -> familyItem(rs))
                    .list();
            addActiveStudents(content, scoped, params);
            return result.content(content).page(metadata(page, size, total));
        });
    }

    /** AC-20b: names the active students of the listed families, in the caller's scope only (AC-28). */
    private void addActiveStudents(List<FamilyListItem> families, String scoped, Map<String, Object> params) {
        if (families.isEmpty()) {
            return;
        }
        Map<UUID, FamilyListItem> byId = new LinkedHashMap<>();
        families.forEach(family -> byId.put(family.getId(), family));
        Map<UUID, EstablishmentRef> refs = views.establishments();
        jdbcClient
                .sql("SELECT s.id, s.family_id, s.last_name_fr, s.first_name_fr, s.last_name_ar, s.first_name_ar,"
                        + " s.establishment_id FROM student s WHERE s.tenant_id = :tenantId AND s.status = 'ACTIVE'"
                        + " AND s.family_id IN (:families)" + scoped + " ORDER BY s.created_at, s.id")
                .params(params)
                .param("families", byId.keySet())
                .query(rs -> {
                    PersonNames names = names(rs);
                    byId.get(rs.getObject("family_id", UUID.class))
                            .addActiveStudentsItem(new FamilyListStudent()
                                    .id(rs.getObject("id", UUID.class))
                                    .lastNameFr(names.lastNameFr())
                                    .firstNameFr(names.firstNameFr())
                                    .lastNameAr(names.lastNameAr())
                                    .firstNameAr(names.firstNameAr())
                                    .establishment(StudentProjection.establishment(
                                            rs.getObject("establishment_id", UUID.class), refs)));
                });
        var enrollments = enrollmentViews.current(families.stream()
                .flatMap(family -> family.getActiveStudents().stream())
                .map(FamilyListStudent::getId)
                .toList());
        families.forEach(family -> family.getActiveStudents()
                .forEach(student -> student.currentEnrollment(enrollments.get(student.getId()))));
    }

    /** The tab as a condition on {@code student s}. */
    private static String studentTab(StudentStatusFilter status, boolean incomplete) {
        String condition = status == StudentStatusFilter.ALL ? "TRUE" : "s.status = '" + status.getValue() + "'";
        return incomplete ? condition + " AND " + INCOMPLETE_STUDENT : condition;
    }

    /** {@code condition}: constant SQL starting with AND, on {@code student s} of {@code family f}. */
    private static String existsStudent(String condition) {
        return "EXISTS (SELECT 1 FROM student s WHERE s.tenant_id = f.tenant_id AND s.family_id = f.id" + condition
                + ")";
    }

    /** True when a guardian of {@code family f} lacks {@code nameColumn} (last and first names come in pairs). */
    private static String guardianWithout(String nameColumn) {
        return "EXISTS (SELECT 1 FROM guardian m WHERE m.tenant_id = f.tenant_id AND m.family_id = f.id AND m."
                + nameColumn + " IS NULL)";
    }

    // ------------------------------------------------------------------------------------ search

    /** Design 4.5: matricule prefix, guardian phone digits (≥ 4) or every name token as a word prefix, in the
     * names of the student or of one guardian. */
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
                        + " AND g.family_id = s.family_id AND (g.phone LIKE :phoneDigits ESCAPE '\\'"
                        + " OR g.second_phone LIKE :phoneDigits ESCAPE '\\'))");
            }
        } else {
            String tokens = tokenConditions("s.search_text", q, params);
            if (tokens != null) {
                conditions.add(tokens);
                // IMP-007: or the name of a guardian of the family (same words, same parameters)
                conditions.add("EXISTS (SELECT 1 FROM guardian g WHERE g.tenant_id = s.tenant_id"
                        + " AND g.family_id = s.family_id AND " + tokenConditions("g.search_text", q, params) + ")");
            }
        }
        return String.join(" OR ", conditions);
    }

    /** AC-20: guardian name tokens, or guardian phone digits (≥ 4), on guardian alias {@code q}. */
    static String familySearch(String q, Map<String, Object> params) {
        String digits = PHONE_SEPARATORS.matcher(q).replaceAll("");
        if (DIGITS.matcher(digits).matches() && digits.length() >= MIN_PHONE_DIGITS) {
            params.put("phoneDigits", "%" + escape(digits) + "%");
            return "(q.phone LIKE :phoneDigits ESCAPE '\\' OR q.second_phone LIKE :phoneDigits ESCAPE '\\')";
        }
        String tokens = tokenConditions("q.search_text", q, params);
        return tokens == null ? "FALSE" : tokens;
    }

    static @Nullable String tokenConditions(String column, String q, Map<String, Object> params) {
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

    private static StudentListItem studentItem(ResultSet rs, Map<UUID, EstablishmentRef> refs, LocalDate today)
            throws SQLException {
        PersonNames names = names(rs);
        LocalDate birthDate = rs.getObject("birth_date", LocalDate.class);
        List<DocumentGap> gaps = StudentProjection.nameGaps(names);
        if (birthDate == null) {
            gaps.add(DocumentGap.BIRTH_DATE);
        }
        if (rs.getString("gender") == null) {
            gaps.add(DocumentGap.GENDER);
        }
        if (rs.getString("primary_phone") == null) {
            gaps.add(DocumentGap.PHONE);
        }
        return new StudentListItem()
                .id(rs.getObject("id", UUID.class))
                .matricule(rs.getString("matricule"))
                .familyId(rs.getObject("family_id", UUID.class))
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr())
                .status(com.myschool.api.model.StudentStatus.fromValue(rs.getString("status")))
                .establishment(StudentProjection.establishment(rs.getObject("establishment_id", UUID.class), refs))
                // the birth date stays on the server (AC-19c)
                .age(birthDate == null ? null : Period.between(birthDate, today).getYears())
                .gender(rs.getString("gender") == null ? null : Gender.fromValue(rs.getString("gender")))
                .createdAt(rs.getObject("created_at", OffsetDateTime.class))
                .primaryGuardian(new com.myschool.api.model.PersonNames()
                        .lastNameFr(rs.getString("g_last_name_fr"))
                        .firstNameFr(rs.getString("g_first_name_fr"))
                        .lastNameAr(rs.getString("g_last_name_ar"))
                        .firstNameAr(rs.getString("g_first_name_ar")))
                .primaryGuardianPhone(rs.getString("primary_phone"))
                .documentGaps(gaps);
    }

    private static FamilyListItem familyItem(ResultSet rs) throws SQLException {
        PersonNames names = names(rs);
        String relationship = rs.getString("relationship");
        List<DocumentGap> gaps = new ArrayList<>();
        if (rs.getBoolean("missing_fr")) {
            gaps.add(DocumentGap.NAME_FR);
        }
        if (rs.getBoolean("missing_ar")) {
            gaps.add(DocumentGap.NAME_AR);
        }
        if (rs.getString("phone") == null) {
            gaps.add(DocumentGap.PHONE);
        }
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
                .activeStudentCount(rs.getInt("active_count"))
                .activeStudents(new ArrayList<>())
                .guardianGaps(gaps);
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
