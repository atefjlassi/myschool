package com.myschool.teaching.internal.service;

import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.LevelSubjectRef;
import com.myschool.api.model.MyClass;
import com.myschool.api.model.MyClassSummary;
import com.myschool.api.model.MyClasses;
import com.myschool.api.model.MySchoolClasses;
import com.myschool.api.model.SubjectNames;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.StudentApi;
import com.myschool.teaching.internal.service.CurrentTeacherClasses.Held;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * What the calling teacher sees (F-111 AC-12 to AC-15): their classes of today, and the pupils of one of them. Both
 * conditions of ADR-0029 §2 are checked at each call. Only the {@code TEACHER} grants count: another role of the same
 * person opens nothing here.
 */
@Service
@RequiredArgsConstructor
public class MyClassesService {

    private final CurrentTeacherClasses currentClasses;
    private final TeacherSubjects teacherSubjects;
    private final StudentApi studentApi;
    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess access;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;

    /** The classes of the caller in one school. */
    private record School(EstablishmentSummary establishment, AcademicYearRef year, List<Held> classes) {}

    public MyClasses myClasses() {
        return transactions.readOnly(() -> {
            List<School> schools = schools();
            Map<UUID, Long> counts = studentApi.pupilCounts(schools.stream()
                    .flatMap(school -> school.classes().stream())
                    .map(held -> held.schoolClass().id())
                    .toList());
            Map<UUID, List<LevelSubjectRef>> given = teacherSubjects.of(schools.stream()
                    .flatMap(school -> school.classes().stream())
                    .map(Held::link)
                    .toList());
            return new MyClasses()
                    .severalSchools(teacherSchools().size() > 1)
                    .schools(schools.stream()
                            .map(school -> new MySchoolClasses()
                                    .establishment(TeachingViews.establishment(school.establishment()))
                                    .academicYearLabel(school.year().label())
                                    .classes(school.classes().stream()
                                            .map(held -> new MyClassSummary()
                                                    .schoolClassId(
                                                            held.schoolClass().id())
                                                    .name(held.schoolClass().name())
                                                    .level(TeachingViews.level(held.level()))
                                                    .subjects(names(given.get(
                                                            held.link().getId())))
                                                    .pupilCount(counts.getOrDefault(
                                                            held.schoolClass().id(), 0L)))
                                            .toList()))
                            .toList());
        });
    }

    /** Writes {@code teacherClass.viewed}, one per call (AC-19); a 404 writes nothing. */
    public MyClass myClass(UUID schoolClassId) {
        return transactions.inTransaction(() -> {
            for (School school : schools()) {
                for (Held held : school.classes()) {
                    if (held.schoolClass().id().equals(schoolClassId)) {
                        auditLog.record(TeachingAuditActions.entry(
                                TeachingAuditActions.VIEWED, tenantContext.requireTenant(), schoolClassId, caller()));
                        return new MyClass()
                                .schoolClassId(schoolClassId)
                                .name(held.schoolClass().name())
                                .level(TeachingViews.level(held.level()))
                                .establishment(TeachingViews.establishment(school.establishment()))
                                .academicYearLabel(school.year().label())
                                .subjects(names(teacherSubjects
                                        .of(List.of(held.link()))
                                        .get(held.link().getId())))
                                .pupils(studentApi.pupilsOfClass(schoolClassId).stream()
                                        .map(TeachingViews::pupil)
                                        .toList());
                    }
                }
            }
            throw ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND);
        });
    }

    /** F-201 AC-20: names only, never a coefficient. */
    private static List<SubjectNames> names(@Nullable List<LevelSubjectRef> subjects) {
        return subjects == null
                ? List.of()
                : subjects.stream().map(TeachingViews::subjectNames).toList();
    }

    /** Schools where the caller has at least one class, in the order of the organization. */
    private List<School> schools() {
        Set<UUID> mine = teacherSchools();
        if (mine.isEmpty()) {
            return List.of();
        }
        return establishmentApi.findAll().stream()
                .filter(establishment -> mine.contains(establishment.id()))
                .flatMap(establishment -> currentClasses.currentYear(establishment.id()).stream()
                        .map(year -> new School(establishment, year, currentClasses.of(caller(), year))))
                .filter(school -> !school.classes().isEmpty())
                .toList();
    }

    /** A TEACHER access without a school opens nothing (ADR-0029 §3). */
    private Set<UUID> teacherSchools() {
        return access.currentGrants().stream()
                .filter(grant -> grant.role() == Role.TEACHER)
                .map(AccessGrant::establishmentId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
    }

    private UUID caller() {
        return tenantContext.currentUserId().orElseThrow();
    }
}
