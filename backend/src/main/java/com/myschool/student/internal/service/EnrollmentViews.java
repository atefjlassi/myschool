package com.myschool.student.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.ClassOverview;
import com.myschool.api.model.ClassOverviewClass;
import com.myschool.api.model.ClassOverviewLevel;
import com.myschool.api.model.CurrentEnrollment;
import com.myschool.api.model.EnrollmentClass;
import com.myschool.api.model.EnrollmentLevel;
import com.myschool.api.model.EnrollmentList;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.OrganizationApi;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.StudentStatus;
import com.myschool.student.internal.domain.Enrollment;
import com.myschool.student.internal.domain.EnrollmentPlacement;
import com.myschool.student.internal.domain.EnrollmentPlacementRepository;
import com.myschool.student.internal.domain.EnrollmentRepository;
import com.myschool.student.internal.domain.Student;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Response bodies of enrollments (F-103). Reads the student module's tables; the names of levels and
 * classes come from {@link AcademicStructureApi}.
 */
@Component
@RequiredArgsConstructor
public class EnrollmentViews {

    /** Open placements of active students: the students "in" a class or a level (AC-7). */
    private static final String COUNTS = """
            SELECT p.offered_level_id, p.school_class_id, count(*) AS students,
                   count(*) FILTER (WHERE s.gender = 'FEMALE') AS girls,
                   count(*) FILTER (WHERE s.gender = 'MALE') AS boys
              FROM enrollment e
              JOIN enrollment_placement p
                ON p.tenant_id = e.tenant_id AND p.enrollment_id = e.id AND p.to_date IS NULL
              JOIN student s ON s.tenant_id = e.tenant_id AND s.id = e.student_id AND s.status = 'ACTIVE'
             WHERE e.tenant_id = :tenantId AND e.academic_year_id = :yearId AND e.ended_on IS NULL
             GROUP BY p.offered_level_id, p.school_class_id
            """;

    private final AcademicStructureApi academic;
    private final EstablishmentApi establishmentApi;
    private final OrganizationApi organizationApi;
    private final EnrollmentRepository enrollmentRepository;
    private final EnrollmentPlacementRepository placementRepository;
    private final StudentAccess access;
    private final StudentRules rules;
    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;
    private final Transactions transactions;

    /** Students of one class or of one level without a class. */
    private record Count(long students, long girls, long boys) {
        static final Count NONE = new Count(0, 0, 0);
    }

    // ------------------------------------------------------------------------- one student

    EnrollmentList list(Student student) {
        List<Enrollment> enrollments = enrollmentRepository.findByStudentId(student.getId());
        List<com.myschool.api.model.Enrollment> content = new ArrayList<>();
        for (Enrollment enrollment : enrollments) {
            content.add(enrollment(enrollment, student));
        }
        content.sort(Comparator.comparing(com.myschool.api.model.Enrollment::getYearEndDate)
                .reversed());
        List<UUID> taken = enrollments.stream()
                .filter(e -> e.getEndedOn() == null)
                .map(Enrollment::getAcademicYearId)
                .toList();
        boolean canEnroll = writable(student)
                && academic.years(student.getEstablishmentId()).stream()
                        .anyMatch(year -> !year.endDate().isBefore(rules.today()) && !taken.contains(year.id()));
        return new EnrollmentList().content(content).canEnroll(canEnroll);
    }

    com.myschool.api.model.Enrollment enrollment(Enrollment enrollment, Student student) {
        AcademicYearRef year = academic.findYear(enrollment.getAcademicYearId()).orElseThrow();
        List<EnrollmentPlacement> placements =
                placementRepository.findByEnrollmentIdOrderByFromDateDesc(enrollment.getId());
        Map<UUID, OfferedLevelRef> levels = levels(
                placements.stream().map(EnrollmentPlacement::getOfferedLevelId).toList());
        Map<UUID, ClassRef> classes = classes(
                placements.stream().map(EnrollmentPlacement::getSchoolClassId).toList());
        boolean open = !year.endDate().isBefore(rules.today());
        List<com.myschool.api.model.Enrollment.AllowedActionsEnum> actions = new ArrayList<>();
        if (open && writable(student) && access.can(enrollment.getEstablishmentId(), StudentRoles.WRITE)) {
            if (enrollment.getEndedOn() == null) {
                actions.add(com.myschool.api.model.Enrollment.AllowedActionsEnum.CHANGE_CLASS);
            }
            actions.add(com.myschool.api.model.Enrollment.AllowedActionsEnum.CANCEL);
        }
        return new com.myschool.api.model.Enrollment()
                .id(enrollment.getId())
                .version(enrollment.getVersion())
                .academicYearId(year.id())
                .academicYearLabel(year.label())
                .yearEndDate(year.endDate())
                .establishment(establishment(enrollment.getEstablishmentId()))
                .placements(placements.stream()
                        .map(placement -> new com.myschool.api.model.EnrollmentPlacement()
                                .level(level(levels.get(placement.getOfferedLevelId())))
                                .schoolClass(schoolClass(classes.get(placement.getSchoolClassId())))
                                .fromDate(placement.getFromDate())
                                .toDate(placement.getToDate()))
                        .toList())
                .endedOn(enrollment.getEndedOn())
                .endReason(
                        enrollment.getEndReason() == null
                                ? null
                                : com.myschool.api.model.EnrollmentEndReason.fromValue(
                                        enrollment.getEndReason().name()))
                .allowedActions(actions);
    }

    private boolean writable(Student student) {
        return student.getStatus() == StudentStatus.ACTIVE
                && access.can(student.getEstablishmentId(), StudentRoles.WRITE)
                && organizationApi
                        .findStatus(tenantContext.requireTenant())
                        .map(status -> status.isOpen())
                        .orElse(false);
    }

    // --------------------------------------------------------------- current class of students (AC-18)

    /** Current school year of every establishment of the tenant that has one, by establishment. */
    Map<UUID, AcademicYearRef> currentYears() {
        Map<UUID, AcademicYearRef> years = new HashMap<>();
        establishmentApi
                .findAll()
                .forEach(establishment -> academic.currentYear(establishment.id(), rules.today())
                        .ifPresent(year -> years.put(establishment.id(), year)));
        return years;
    }

    /** Level and class of each student in the current year of the enrollment's establishment. */
    Map<UUID, CurrentEnrollment> current(Collection<UUID> studentIds) {
        Map<UUID, AcademicYearRef> years = studentIds.isEmpty()
                ? Map.of()
                : currentYears().values().stream().collect(Collectors.toMap(AcademicYearRef::id, Function.identity()));
        if (years.isEmpty()) {
            return Map.of();
        }
        record Row(
                UUID studentId,
                UUID enrollmentId,
                UUID yearId,
                UUID levelId,
                @Nullable UUID classId) {}
        List<Row> rows = jdbcClient
                .sql("SELECT e.student_id, e.id, e.academic_year_id, p.offered_level_id, p.school_class_id"
                        + " FROM enrollment e JOIN enrollment_placement p ON p.tenant_id = e.tenant_id"
                        + " AND p.enrollment_id = e.id AND p.to_date IS NULL WHERE e.tenant_id = :tenantId"
                        + " AND e.student_id IN (:students) AND e.academic_year_id IN (:years) AND e.ended_on IS NULL")
                .param("tenantId", tenantContext.requireTenant())
                .param("students", List.copyOf(studentIds))
                .param("years", List.copyOf(years.keySet()))
                .query((rs, n) -> new Row(
                        rs.getObject("student_id", UUID.class),
                        rs.getObject("id", UUID.class),
                        rs.getObject("academic_year_id", UUID.class),
                        rs.getObject("offered_level_id", UUID.class),
                        rs.getObject("school_class_id", UUID.class)))
                .list();
        Map<UUID, OfferedLevelRef> levels =
                levels(rows.stream().map(Row::levelId).toList());
        Map<UUID, ClassRef> classes = classes(rows.stream().map(Row::classId).toList());
        Map<UUID, CurrentEnrollment> result = new HashMap<>();
        for (Row row : rows) {
            result.put(
                    row.studentId(),
                    new CurrentEnrollment()
                            .enrollmentId(row.enrollmentId())
                            .academicYearLabel(years.get(row.yearId()).label())
                            .level(level(levels.get(row.levelId())))
                            .schoolClass(schoolClass(classes.get(row.classId()))));
        }
        return result;
    }

    // ------------------------------------------------------------------------- classes (AC-7, AC-14)

    public ClassOverview overview(UUID establishmentId, UUID academicYearId) {
        return transactions.readOnly(() -> {
            AcademicYearRef year = requireYear(establishmentId, academicYearId);
            Map<UUID, Count> byClass = new HashMap<>();
            Map<UUID, Count> withoutClass = new HashMap<>();
            counts(academicYearId, byClass, withoutClass);
            Map<UUID, List<ClassRef>> classes = academic.classes(academicYearId).stream()
                    .filter(ClassRef::active)
                    .sorted(Comparator.comparing(ClassRef::name))
                    .collect(Collectors.groupingBy(ClassRef::offeredLevelId));
            return new ClassOverview()
                    .academicYearId(year.id())
                    .academicYearLabel(year.label())
                    .open(!year.endDate().isBefore(rules.today()))
                    .levels(academic.offeredLevels(academicYearId).stream()
                            .filter(OfferedLevelRef::active)
                            .map(level -> new ClassOverviewLevel()
                                    .level(level(level))
                                    .classes(classes.getOrDefault(level.id(), List.of()).stream()
                                            .map(c -> overviewClass(c, byClass.getOrDefault(c.id(), Count.NONE)))
                                            .toList())
                                    .withoutClassCount(withoutClass
                                            .getOrDefault(level.id(), Count.NONE)
                                            .students()))
                            .toList());
        });
    }

    ClassOverviewClass overviewClass(ClassRef schoolClass) {
        Map<UUID, Count> byClass = new HashMap<>();
        counts(schoolClass.academicYearId(), byClass, new HashMap<>());
        return overviewClass(schoolClass, byClass.getOrDefault(schoolClass.id(), Count.NONE));
    }

    /** 404 unless the year belongs to that establishment of the tenant. */
    AcademicYearRef requireYear(UUID establishmentId, UUID academicYearId) {
        if (!establishmentApi.exists(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
        return academic.findYear(academicYearId)
                .filter(year -> year.establishmentId().equals(establishmentId))
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.ACADEMIC_YEAR_NOT_FOUND));
    }

    private void counts(UUID yearId, Map<UUID, Count> byClass, Map<UUID, Count> withoutClass) {
        jdbcClient
                .sql(COUNTS)
                .param("tenantId", tenantContext.requireTenant())
                .param("yearId", yearId)
                .query(rs -> {
                    UUID classId = rs.getObject("school_class_id", UUID.class);
                    Count count = new Count(rs.getLong("students"), rs.getLong("girls"), rs.getLong("boys"));
                    if (classId == null) {
                        withoutClass.put(rs.getObject("offered_level_id", UUID.class), count);
                    } else {
                        byClass.put(classId, count);
                    }
                });
    }

    private static ClassOverviewClass overviewClass(ClassRef schoolClass, Count count) {
        return new ClassOverviewClass()
                .id(schoolClass.id())
                .name(schoolClass.name())
                .capacity(schoolClass.capacity())
                .studentCount(count.students())
                .girlCount(count.girls())
                .boyCount(count.boys());
    }

    // ---------------------------------------------------------------------------------- helpers

    private Map<UUID, OfferedLevelRef> levels(Collection<UUID> ids) {
        return academic.findOfferedLevels(ids.stream().distinct().toList()).stream()
                .collect(Collectors.toMap(OfferedLevelRef::id, Function.identity()));
    }

    private Map<UUID, ClassRef> classes(Collection<UUID> ids) {
        return academic
                .findClasses(ids.stream().filter(Objects::nonNull).distinct().toList())
                .stream()
                .collect(Collectors.toMap(ClassRef::id, Function.identity()));
    }

    private EstablishmentRef establishment(UUID id) {
        return establishmentApi
                .findSummary(id)
                .map(summary -> new EstablishmentRef()
                        .id(summary.id())
                        .nameFr(summary.nameFr())
                        .nameAr(summary.nameAr()))
                .orElseGet(() -> new EstablishmentRef().id(id).nameFr(""));
    }

    private static EnrollmentLevel level(OfferedLevelRef level) {
        return new EnrollmentLevel()
                .id(level.id())
                .catalogLevelId(level.catalogLevelId())
                .labelFr(level.labelFr())
                .labelAr(level.labelAr())
                .shortCode(level.shortCode());
    }

    private static @Nullable EnrollmentClass schoolClass(@Nullable ClassRef schoolClass) {
        return schoolClass == null
                ? null
                : new EnrollmentClass().id(schoolClass.id()).name(schoolClass.name());
    }
}
