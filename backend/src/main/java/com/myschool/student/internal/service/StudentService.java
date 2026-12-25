package com.myschool.student.internal.service;

import static com.myschool.student.StudentAuditActions.FAMILY_DELETED;
import static com.myschool.student.StudentAuditActions.GUARDIAN_DELETED;
import static com.myschool.student.StudentAuditActions.STUDENT_ARCHIVED;
import static com.myschool.student.StudentAuditActions.STUDENT_DELETED;
import static com.myschool.student.StudentAuditActions.STUDENT_ESTABLISHMENT_CHANGED;
import static com.myschool.student.StudentAuditActions.STUDENT_MOVED_FAMILY;
import static com.myschool.student.StudentAuditActions.STUDENT_RESTORED;
import static com.myschool.student.StudentAuditActions.STUDENT_UPDATED;
import static com.myschool.student.StudentAuditActions.STUDENT_VIEWED;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;
import static com.myschool.student.StudentAuditActions.TARGET_GUARDIAN;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.api.model.StudentArchiveRequest;
import com.myschool.api.model.StudentDeletion;
import com.myschool.api.model.StudentDetail;
import com.myschool.api.model.StudentEstablishmentChangeRequest;
import com.myschool.api.model.StudentMoveRequest;
import com.myschool.api.model.StudentUpdateRequest;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.ReferenceProbe;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.ArchiveReason;
import com.myschool.student.Gender;
import com.myschool.student.PaidInstallments;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentStatus;
import com.myschool.student.internal.domain.Family;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.MatriculeSequencer;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * One student: detail (writes {@code student.viewed}), edit, archive, restore, move to another family,
 * change of establishment, delete (F-102 design 6.6, 6.7, 6.9, 7.2). Every record is loaded through {@link
 * StudentAccess}; every write runs in {@code AuditLog.guard}.
 */
@Service
@RequiredArgsConstructor
public class StudentService {

    /**
     * Tables of the family aggregate: their foreign keys are not "references" (design 6.9). The staff mark (F-104)
     * means nothing without its family and is deleted with it.
     */
    static final Set<String> AGGREGATE_TABLES = Set.of("guardian", "student", "staff_family");

    static final String NAME_LAST_FR = "lastNameFr";
    static final String NAME_FIRST_FR = "firstNameFr";
    static final String NAME_LAST_AR = "lastNameAr";
    static final String NAME_FIRST_AR = "firstNameAr";

    private final StudentAccess access;
    private final StudentRules rules;
    private final StudentViews views;
    private final EnrollmentService enrollments;
    private final StudentRepository studentRepository;
    private final FamilyRepository familyRepository;
    private final GuardianRepository guardianRepository;
    private final MatriculeSequencer sequencer;
    private final ReferenceProbe referenceProbe;
    private final EntityManager entityManager;
    private final AuditLog auditLog;
    private final Transactions transactions;
    private final TenantContext tenantContext;

    /** AC-32: one {@code student.viewed} per call, in a read-write transaction; a 404 writes nothing. */
    public StudentDetail get(UUID studentId) {
        return transactions.inTransaction(() -> {
            Student student = access.loadReadable(studentId);
            auditLog.record(entry(STUDENT_VIEWED, studentId));
            return views.studentDetail(student);
        });
    }

    /** Merge PATCH (absent = unchanged); the final state is validated (AC-21). */
    public StudentDetail update(UUID studentId, StudentUpdateRequest request, Set<String> present) {
        return write(STUDENT_UPDATED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.WRITE);
            if (present.contains("matricule") && !access.can(student.getEstablishmentId(), StudentRoles.MANAGE)) {
                throw StudentAccess.forbidden();
            }
            checkVersion(student.getVersion(), request.getVersion());
            List<ApiProblem.FieldError> errors = new ArrayList<>();
            PersonNames current = student.getNames();
            boolean namesChanged = present.contains(NAME_LAST_FR)
                    || present.contains(NAME_FIRST_FR)
                    || present.contains(NAME_LAST_AR)
                    || present.contains(NAME_FIRST_AR);
            PersonNames names = rules.names(
                    new PersonNames(
                            present.contains(NAME_LAST_FR) ? request.getLastNameFr() : current.lastNameFr(),
                            present.contains(NAME_FIRST_FR) ? request.getFirstNameFr() : current.firstNameFr(),
                            present.contains(NAME_LAST_AR) ? request.getLastNameAr() : current.lastNameAr(),
                            present.contains(NAME_FIRST_AR) ? request.getFirstNameAr() : current.firstNameAr()),
                    "",
                    errors);
            LocalDate birthDate = present.contains("birthDate")
                    ? rules.birthDate(request.getBirthDate(), "birthDate", errors)
                    : student.getBirthDate();
            String notes =
                    present.contains("notes") ? rules.notes(request.getNotes(), "notes", errors) : student.getNotes();
            String matricule = student.getMatricule();
            if (present.contains("matricule")) {
                matricule = rules.matricule(request.getMatricule(), "matricule", errors);
                if (matricule == null) {
                    errors.add(new ApiProblem.FieldError("matricule", ProblemCodes.VALIDATION_REQUIRED));
                }
            }
            StudentRules.throwIfAny(errors);
            if (namesChanged) {
                student.setNames(names);
            }
            student.setBirthDate(birthDate);
            student.setNotes(notes);
            if (present.contains("gender")) {
                student.setGender(
                        request.getGender() == null
                                ? null
                                : Gender.valueOf(request.getGender().name()));
            }
            if (!Objects.equals(matricule, student.getMatricule())) {
                if (!sequencer.reserveManual(matricule, studentId)) {
                    throw matriculeInUse();
                }
                student.setMatricule(matricule);
            }
            try {
                studentRepository.saveAndFlush(student);
            } catch (DataIntegrityViolationException e) {
                if (DataIntegrity.isUniqueViolation(e, RegistrationService.UNIQUE_MATRICULE)) {
                    throw matriculeInUse();
                }
                throw e;
            }
            auditLog.record(entry(STUDENT_UPDATED, studentId));
            return views.studentDetail(student);
        });
    }

    /** AC-22: ACTIVE only ({@code 409 student.invalidStatus}), date not in the future, reason required. */
    public StudentDetail archive(UUID studentId, StudentArchiveRequest request) {
        return write(STUDENT_ARCHIVED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.WRITE);
            checkVersion(student.getVersion(), request.getVersion());
            if (student.getStatus() != StudentStatus.ACTIVE) {
                throw ApiProblemException.conflict(ProblemCodes.STUDENT_INVALID_STATUS);
            }
            List<ApiProblem.FieldError> errors = new ArrayList<>();
            if (request.getArchivedOn() == null) {
                errors.add(new ApiProblem.FieldError("archivedOn", ProblemCodes.VALIDATION_REQUIRED));
            } else if (request.getArchivedOn().isAfter(rules.today())) {
                errors.add(new ApiProblem.FieldError("archivedOn", ProblemCodes.STUDENT_ARCHIVE_DATE_IN_FUTURE));
            }
            if (request.getReason() == null) {
                errors.add(new ApiProblem.FieldError("reason", ProblemCodes.VALIDATION_REQUIRED));
            }
            StudentRules.throwIfAny(errors);
            PaidInstallments paid =
                    enrollments.paidChoice(request.getPaidInstallmentsChoice(), student.getEstablishmentId());
            student.archive(
                    request.getArchivedOn(),
                    ArchiveReason.valueOf(request.getReason().name()));
            studentRepository.saveAndFlush(student);
            enrollments.onArchive(student, request.getArchivedOn(), paid);
            auditLog.record(entry(STUDENT_ARCHIVED, studentId));
            return views.studentDetail(student);
        });
    }

    /** AC-22: ARCHIVED only; OWNER/DIRECTOR. */
    public StudentDetail restore(UUID studentId, Long version) {
        return write(STUDENT_RESTORED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.MANAGE);
            checkVersion(student.getVersion(), version);
            if (student.getStatus() != StudentStatus.ARCHIVED) {
                throw ApiProblemException.conflict(ProblemCodes.STUDENT_INVALID_STATUS);
            }
            enrollments.lockForRestore(studentId);
            student.restore();
            studentRepository.saveAndFlush(student);
            enrollments.onRestore(student);
            auditLog.record(entry(STUDENT_RESTORED, studentId));
            return views.studentDetail(student);
        });
    }

    /** AC-12: the target family must be visible (404 otherwise) and different; an emptied family remains. */
    public StudentDetail moveToFamily(UUID studentId, StudentMoveRequest request) {
        return write(STUDENT_MOVED_FAMILY, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.MANAGE);
            checkVersion(student.getVersion(), request.getVersion());
            Family target = access.findFamily(request.getTargetFamilyId(), access.readScope())
                    .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FAMILY_NOT_FOUND));
            if (target.getId().equals(student.getFamilyId())) {
                throw new FieldValidationException("targetFamilyId", ProblemCodes.VALIDATION_INVALID);
            }
            UUID previous = student.getFamilyId();
            student.setFamilyId(target.getId());
            studentRepository.saveAndFlush(student);
            enrollments.onFamilyChange(student, previous);
            auditLog.record(entry(STUDENT_MOVED_FAMILY, studentId));
            return views.studentDetail(student);
        });
    }

    /**
     * AC-24 (OWNER): an establishment-bound reference to the wide key makes it {@code 409 student.inUse}. The
     * running enrollment ends, past years stay (F-103 AC-12).
     */
    public StudentDetail changeEstablishment(UUID studentId, StudentEstablishmentChangeRequest request) {
        return write(STUDENT_ESTABLISHMENT_CHANGED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.OWNER);
            checkVersion(student.getVersion(), request.getVersion());
            UUID target = request.getEstablishmentId();
            if (target == null || target.equals(student.getEstablishmentId())) {
                throw new FieldValidationException("establishmentId", ProblemCodes.VALIDATION_INVALID);
            }
            access.requireEstablishment(target, "establishmentId", StudentRoles.OWNER);
            // level and class first (lock order), then the student
            EnrollmentService.Target place = enrollments.resolveCurrent(
                    target,
                    request.getEnrollment(),
                    "enrollment.",
                    Boolean.TRUE.equals(request.getConfirmOverCapacity()));
            if (student.getStatus() != StudentStatus.ACTIVE && place != null) {
                throw ApiProblemException.conflict(ProblemCodes.STUDENT_INVALID_STATUS);
            }
            // a payment may be waiting to commit (F-105)
            entityManager.refresh(student, LockModeType.PESSIMISTIC_WRITE);
            checkVersion(student.getVersion(), request.getVersion());
            enrollments.onEstablishmentChange(
                    student, enrollments.paidChoice(request.getPaidInstallmentsChoice(), student.getEstablishmentId()));
            student.setEstablishmentId(target);
            try {
                studentRepository.saveAndFlush(student);
            } catch (DataIntegrityViolationException e) {
                throw DataIntegrity.inUseOr(e, ProblemCodes.STUDENT_IN_USE);
            }
            auditLog.record(entry(STUDENT_ESTABLISHMENT_CHANGED, studentId));
            enrollments.enrollNow(List.of(student), place, Boolean.TRUE.equals(request.getChargeRegistrationFee()));
            return views.studentDetail(student);
        });
    }

    /**
     * AC-23: refused when referenced ({@code 409 student.inUse}); the family goes too when it has no other
     * student and no reference. The matricule stays reserved (never reissued).
     */
    public StudentDeletion delete(UUID studentId, Long version) {
        return write(STUDENT_DELETED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.MANAGE);
            checkVersion(student.getVersion(), version);
            Family family = familyRepository.findInTenant(student.getFamilyId()).orElseThrow();
            entityManager.refresh(family, LockModeType.PESSIMISTIC_WRITE);
            if (referenceProbe.isReferenced("student", studentId, AGGREGATE_TABLES)) {
                throw ApiProblemException.conflict(ProblemCodes.STUDENT_IN_USE);
            }
            try {
                studentRepository.delete(student);
                studentRepository.flush();
            } catch (DataIntegrityViolationException e) {
                throw DataIntegrity.inUseOr(e, ProblemCodes.STUDENT_IN_USE);
            }
            auditLog.record(entry(STUDENT_DELETED, studentId));
            boolean familyDeleted = studentRepository.countByFamilyId(family.getId()) == 0
                    && !referenceProbe.isReferenced("family", family.getId(), AGGREGATE_TABLES);
            if (familyDeleted) {
                deleteFamily(family);
            }
            return new StudentDeletion().familyDeleted(familyDeleted);
        });
    }

    /** Deletes a family and (by cascade) its guardians, auditing each; the caller checked the rules. */
    void deleteFamily(Family family) {
        UUID tenantId = tenantContext.requireTenant();
        for (Guardian guardian : guardianRepository.findByFamilyIdOrderByPrimaryDescCreatedAtAscIdAsc(family.getId())) {
            auditLog.record(AuditEntry.builder(GUARDIAN_DELETED)
                    .tenantId(tenantId)
                    .target(TARGET_GUARDIAN, guardian.getId())
                    .context(TARGET_FAMILY, family.getId())
                    .build());
            entityManager.detach(guardian);
        }
        auditLog.record(AuditEntry.builder(FAMILY_DELETED)
                .tenantId(tenantId)
                .target(TARGET_FAMILY, family.getId())
                .context(TARGET_FAMILY, family.getId())
                .build());
        try {
            familyRepository.delete(family);
            familyRepository.flush();
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.inUseOr(e, ProblemCodes.FAMILY_IN_USE);
        }
    }

    private <T> T write(String action, UUID studentId, Supplier<T> body) {
        return auditLog.guard(entry(action, studentId), () -> transactions.inTransaction(body));
    }

    private AuditEntry entry(String action, UUID studentId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_STUDENT, studentId)
                .build();
    }

    static void checkVersion(Long current, @Nullable Long expected) {
        if (expected == null || !Objects.equals(current, expected)) {
            throw new ApiProblemException(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
        }
    }

    private static ApiProblemException matriculeInUse() {
        return ApiProblemException.conflict(
                ProblemCodes.STUDENT_MATRICULE_IN_USE,
                List.of(new ApiProblem.FieldError("matricule", ProblemCodes.STUDENT_MATRICULE_IN_USE)));
    }
}
