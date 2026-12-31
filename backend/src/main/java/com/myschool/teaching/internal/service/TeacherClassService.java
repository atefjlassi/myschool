package com.myschool.teaching.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.ClassTeacher;
import com.myschool.api.model.ClassTeacherList;
import com.myschool.api.model.TeacherClasses;
import com.myschool.identity.TeacherAccesses;
import com.myschool.identity.TeacherAccesses.Contact;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.teaching.internal.domain.TeacherClass;
import com.myschool.teaching.internal.domain.TeacherClassRepository;
import java.text.Collator;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Classes that an owner or a director gives to a teacher (F-111 AC-6 to AC-10). The controller has checked the role of
 * the caller in the establishment.
 *
 * <p>Lock order: the person, then the classes by id. A stop locks the person, a deactivation the class, so neither can
 * pass a class being given.
 */
@Service
@RequiredArgsConstructor
public class TeacherClassService {

    private final TeacherClassRepository repository;
    private final CurrentTeacherClasses currentClasses;
    private final TeacherClassLinks links;
    private final TeacherAccesses teacherAccesses;
    private final AcademicStructureApi academic;
    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess access;
    private final TenantContext tenantContext;
    private final Transactions transactions;
    private final AuditLog auditLog;

    public TeacherClasses list(UUID establishmentId, UUID userId) {
        return transactions.readOnly(() -> {
            requireEstablishment(establishmentId);
            if (!teacherAccesses.teachesIn(userId, establishmentId)) {
                throw noAccess();
            }
            return view(establishmentId, userId);
        });
    }

    /** All or none; a class the teacher already has is left as it is. */
    public TeacherClasses add(UUID establishmentId, UUID userId, Collection<UUID> schoolClassIds) {
        UUID tenantId = tenantContext.requireTenant();
        return auditLog.guard(
                TeachingAuditActions.entry(TeachingAuditActions.ADDED, tenantId, null, userId),
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = requireChangeable(establishmentId, userId);
                    List<UUID> wanted =
                            schoolClassIds.stream().distinct().sorted().toList();
                    wanted.forEach(id -> academic.lockClass(id)
                            .filter(found ->
                                    found.active() && found.academicYearId().equals(year.id()))
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND)));
                    Set<UUID> held = repository.findByUserIdAndToDateIsNull(userId).stream()
                            .map(TeacherClass::getSchoolClassId)
                            .collect(Collectors.toSet());
                    wanted.stream().filter(id -> !held.contains(id)).forEach(id -> {
                        repository.save(TeacherClass.builder()
                                .userId(userId)
                                .establishmentId(establishmentId)
                                .academicYearId(year.id())
                                .schoolClassId(id)
                                .fromDate(links.today())
                                .build());
                        auditLog.record(TeachingAuditActions.entry(TeachingAuditActions.ADDED, tenantId, id, userId));
                    });
                    repository.flush();
                    return view(establishmentId, userId);
                }));
    }

    public TeacherClasses remove(UUID establishmentId, UUID userId, UUID schoolClassId) {
        return auditLog.guard(
                TeachingAuditActions.entry(
                        TeachingAuditActions.REMOVED, tenantContext.requireTenant(), schoolClassId, userId),
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = requireChangeable(establishmentId, userId);
                    boolean ofThisYear = academic.findClass(schoolClassId)
                            .filter(found -> found.academicYearId().equals(year.id()))
                            .isPresent();
                    if (!ofThisYear || !links.closeOne(userId, establishmentId, schoolClassId)) {
                        throw ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND);
                    }
                    return view(establishmentId, userId);
                }));
    }

    /** AC-10: names for the office; e-mail and id for those who manage the staff. */
    public ClassTeacherList teachersOf(UUID establishmentId, UUID academicYearId, UUID schoolClassId) {
        return transactions.readOnly(() -> {
            requireEstablishment(establishmentId);
            academic.findClass(schoolClassId)
                    .filter(found -> found.establishmentId().equals(establishmentId)
                            && found.academicYearId().equals(academicYearId))
                    .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND));
            boolean manages = access.can(establishmentId, "OWNER", "DIRECTOR");
            Map<UUID, Contact> contacts =
                    teacherAccesses.contacts(repository.findBySchoolClassIdAndToDateIsNull(schoolClassId).stream()
                            .map(TeacherClass::getUserId)
                            .toList());
            Collator french = Collator.getInstance(Locale.FRENCH);
            return new ClassTeacherList()
                    .content(contacts.entrySet().stream()
                            .sorted(Comparator.comparing(entry -> shownName(entry.getValue()), french))
                            .map(entry -> new ClassTeacher()
                                    .displayName(entry.getValue().displayName())
                                    .userId(manages ? entry.getKey() : null)
                                    .email(manages ? entry.getValue().email() : null))
                            .toList());
        });
    }

    /** The current year, for a teacher of this school who cannot be stopped until the end of the transaction. */
    private AcademicYearRef requireChangeable(UUID establishmentId, UUID userId) {
        requireEstablishment(establishmentId);
        if (!teacherAccesses.lockTeachesIn(userId, establishmentId)) {
            throw noAccess();
        }
        return currentClasses
                .currentYear(establishmentId)
                .filter(currentClasses::isOpen)
                .orElseThrow(() -> ApiProblemException.conflict(ProblemCodes.ACADEMIC_YEAR_CLOSED));
    }

    private void requireEstablishment(UUID establishmentId) {
        if (!establishmentApi.exists(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
    }

    private TeacherClasses view(UUID establishmentId, UUID userId) {
        return currentClasses
                .currentYear(establishmentId)
                .map(year -> new TeacherClasses()
                        .academicYearId(year.id())
                        .academicYearLabel(year.label())
                        .open(currentClasses.isOpen(year))
                        .classes(currentClasses.of(userId, year).stream()
                                .map(held -> new com.myschool.api.model.TeacherClass()
                                        .schoolClassId(held.schoolClass().id())
                                        .name(held.schoolClass().name())
                                        .level(TeachingViews.level(held.level()))
                                        .since(held.link().getFromDate()))
                                .toList()))
                .orElseGet(() -> new TeacherClasses().open(false).classes(List.of()));
    }

    private static String shownName(Contact contact) {
        String name = contact.displayName() == null ? contact.email() : contact.displayName();
        return name == null ? "" : name;
    }

    private static ApiProblemException noAccess() {
        return ApiProblemException.conflict(ProblemCodes.TEACHER_NO_ACCESS);
    }
}
