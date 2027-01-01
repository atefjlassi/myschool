package com.myschool.teaching.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.LevelSubjectRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.SubjectTeacher;
import com.myschool.api.model.SubjectTeacherList;
import com.myschool.api.model.TeacherClasses;
import com.myschool.identity.TeacherAccesses;
import com.myschool.identity.TeacherAccesses.Contact;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.teaching.internal.domain.TeacherClass;
import com.myschool.teaching.internal.domain.TeacherClassRepository;
import com.myschool.teaching.internal.domain.TeacherClassSubject;
import com.myschool.teaching.internal.domain.TeacherClassSubjectRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Subjects that a teacher gives in their classes (F-201 AC-11, AC-13 to AC-18). The controller has checked the role of
 * the caller in the establishment.
 *
 * <p>Lock order: the person, the level, then the classes by id. A level that is being saved waits, or makes this wait, so
 * a subject cannot leave the level while it is being given.
 */
@Service
@RequiredArgsConstructor
public class TeacherSubjectService {

    private final TeacherClassRepository teacherClassRepository;
    private final TeacherClassSubjectRepository repository;
    private final TeacherClassService teacherClasses;
    private final TeacherSubjectLinks links;
    private final TeacherAccesses teacherAccesses;
    private final AcademicStructureApi academic;
    private final SchoolDay schoolDay;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;

    /** Each class gets exactly these subjects from today; none means "not said yet". All or none. */
    public TeacherClasses set(
            UUID establishmentId, UUID userId, Collection<UUID> schoolClassIds, Collection<UUID> levelSubjectIds) {
        UUID tenantId = tenantContext.requireTenant();
        return auditLog.guard(
                TeachingAuditActions.entry(TeachingAuditActions.SUBJECTS_SET, tenantId, null, userId),
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = teacherClasses.requireChangeable(establishmentId, userId);
                    List<TeacherClass> held = lockHeld(year, userId, schoolClassIds);
                    UUID levelId = levelOf(held.getFirst());
                    Set<UUID> wanted = Set.copyOf(levelSubjectIds);
                    Set<UUID> known = academic.levelSubjects(List.of(levelId)).stream()
                            .map(LevelSubjectRef::id)
                            .collect(Collectors.toSet());
                    if (!known.containsAll(wanted)) {
                        throw ApiProblemException.notFound(ProblemCodes.SUBJECT_NOT_FOUND);
                    }
                    replace(held, levelId, wanted);
                    return teacherClasses.view(establishmentId, userId);
                }));
    }

    /** AC-11: who has this subject today, by name, for the confirmation before it leaves the level. */
    public SubjectTeacherList teachersOf(
            UUID establishmentId, UUID academicYearId, UUID offeredLevelId, UUID levelSubjectId) {
        return transactions.readOnly(() -> {
            teacherClasses.requireEstablishment(establishmentId);
            academic.findOfferedLevels(List.of(offeredLevelId)).stream()
                    .filter(level -> level.establishmentId().equals(establishmentId)
                            && level.academicYearId().equals(academicYearId)
                            && level.active())
                    .findFirst()
                    .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.OFFERED_LEVEL_NOT_FOUND));
            if (academic.levelSubjects(List.of(offeredLevelId)).stream()
                    .noneMatch(subject -> subject.id().equals(levelSubjectId))) {
                throw ApiProblemException.notFound(ProblemCodes.SUBJECT_NOT_FOUND);
            }
            Map<UUID, List<TeacherClass>> byTeacher = teacherClassRepository
                    .findAllById(repository.findByLevelSubjectIdAndToDateIsNull(levelSubjectId).stream()
                            .map(TeacherClassSubject::getTeacherClassId)
                            .toList())
                    .stream()
                    .collect(Collectors.groupingBy(TeacherClass::getUserId));
            Map<UUID, String> classNames = academic
                    .findClasses(byTeacher.values().stream()
                            .flatMap(List::stream)
                            .map(TeacherClass::getSchoolClassId)
                            .collect(Collectors.toSet()))
                    .stream()
                    .collect(Collectors.toMap(ClassRef::id, ClassRef::name));
            Map<UUID, Contact> contacts = teacherAccesses.contacts(byTeacher.keySet());
            return new SubjectTeacherList()
                    .content(contacts.entrySet().stream()
                            .sorted(TeachingViews.byName())
                            .map(entry -> new SubjectTeacher()
                                    .userId(entry.getKey())
                                    .displayName(entry.getValue().displayName())
                                    .email(entry.getValue().email())
                                    .classNames(byTeacher.get(entry.getKey()).stream()
                                            .map(link -> classNames.get(link.getSchoolClassId()))
                                            .sorted(Comparator.comparing(
                                                    (String name) -> name.toLowerCase(Locale.ROOT)))
                                            .toList()))
                            .toList());
        });
    }

    /** The open links to these classes, with their level and the classes locked. */
    private List<TeacherClass> lockHeld(AcademicYearRef year, UUID userId, Collection<UUID> schoolClassIds) {
        Map<UUID, ClassRef> classes = academic.findClasses(schoolClassIds).stream()
                .filter(found -> found.academicYearId().equals(year.id()))
                .collect(Collectors.toMap(ClassRef::id, Function.identity()));
        if (!classes.keySet().containsAll(schoolClassIds)) {
            throw classNotFound();
        }
        List<UUID> levels = classes.values().stream()
                .map(ClassRef::offeredLevelId)
                .distinct()
                .toList();
        if (levels.size() > 1) {
            throw new FieldValidationException("schoolClassIds", ProblemCodes.CLASS_LEVELS_DIFFER);
        }
        academic.lockOfferedLevel(levels.getFirst())
                .filter(OfferedLevelRef::active)
                .orElseThrow(TeacherSubjectService::classNotFound);
        List<UUID> ordered = classes.keySet().stream().sorted().toList();
        ordered.forEach(id ->
                academic.lockClass(id).filter(ClassRef::active).orElseThrow(TeacherSubjectService::classNotFound));
        Map<UUID, TeacherClass> open = teacherClassRepository.findByUserIdAndToDateIsNull(userId).stream()
                .collect(Collectors.toMap(TeacherClass::getSchoolClassId, Function.identity()));
        if (!open.keySet().containsAll(ordered)) {
            throw classNotFound();
        }
        return ordered.stream().map(open::get).toList();
    }

    private UUID levelOf(TeacherClass link) {
        return academic.findClass(link.getSchoolClassId()).orElseThrow().offeredLevelId();
    }

    private void replace(List<TeacherClass> held, UUID levelId, Set<UUID> wanted) {
        Map<UUID, List<TeacherClassSubject>> given =
                repository
                        .findByTeacherClassIdInAndToDateIsNull(
                                held.stream().map(TeacherClass::getId).toList())
                        .stream()
                        .collect(Collectors.groupingBy(TeacherClassSubject::getTeacherClassId));
        List<UUID> toClose = new ArrayList<>();
        for (TeacherClass link : held) {
            List<TeacherClassSubject> rows = given.getOrDefault(link.getId(), List.of());
            rows.stream()
                    .filter(row -> !wanted.contains(row.getLevelSubjectId()))
                    .forEach(row -> toClose.add(row.getId()));
            Set<UUID> has =
                    rows.stream().map(TeacherClassSubject::getLevelSubjectId).collect(Collectors.toSet());
            wanted.stream().filter(id -> !has.contains(id)).sorted().forEach(id -> open(link, levelId, id));
        }
        repository.flush();
        links.closeRows(toClose);
    }

    private void open(TeacherClass link, UUID levelId, UUID levelSubjectId) {
        repository.save(TeacherClassSubject.builder()
                .teacherClassId(link.getId())
                .schoolClassId(link.getSchoolClassId())
                .offeredLevelId(levelId)
                .levelSubjectId(levelSubjectId)
                .fromDate(schoolDay.today())
                .build());
        auditLog.record(TeachingAuditActions.subject(
                TeachingAuditActions.SUBJECT_ADDED,
                tenantContext.requireTenant(),
                levelSubjectId,
                link.getSchoolClassId(),
                link.getUserId()));
    }

    private static ApiProblemException classNotFound() {
        return ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND);
    }
}
