package com.myschool.student.internal.service;

import static com.myschool.student.StudentAuditActions.FAMILY_CREATED;
import static com.myschool.student.StudentAuditActions.GUARDIAN_CREATED;
import static com.myschool.student.StudentAuditActions.STUDENT_CREATED;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;
import static com.myschool.student.StudentAuditActions.TARGET_GUARDIAN;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.api.model.DuplicateStudent;
import com.myschool.api.model.FamilyRegistrationRequest;
import com.myschool.api.model.GuardianInput;
import com.myschool.api.model.StudentCreated;
import com.myschool.api.model.StudentInFamilyRequest;
import com.myschool.api.model.StudentInput;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.Gender;
import com.myschool.student.GuardianRelationship;
import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.Family;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.MatriculeSequencer;
import com.myschool.student.internal.domain.NameNormalizer;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Registration of a family with its first student ({@code POST /families}, design 6.2) and a new student in
 * an existing family ({@code POST /families/{id}/students}, design 6.5). One transaction each, in this
 * order: field rules, establishment scope, matricule right, phones, duplicates, then the inserts, with the
 * numbering lock taken <em>before</em> anything touches a family row (design 5, lock order). Audited
 * {@code family.created}, {@code guardian.created} (context FAMILY) and {@code student.created}.
 */
@Service
@RequiredArgsConstructor
public class RegistrationService {

    static final String UNIQUE_PHONE = "uq_guardian_tenant_phone";
    static final String UNIQUE_MATRICULE = "uq_student_tenant_matricule";
    static final int MAX_GUARDIANS = 4;

    private final StudentAccess access;
    private final StudentRules rules;
    private final StudentViews views;
    private final EnrollmentService enrollments;
    private final FamilyRepository familyRepository;
    private final GuardianRepository guardianRepository;
    private final StudentRepository studentRepository;
    private final MatriculeSequencer sequencer;
    private final AuditLog auditLog;
    private final Transactions transactions;
    private final TenantContext tenantContext;

    /** Cleaned student fields of a creation request. */
    record StudentFields(
            PersonNames names,
            @Nullable LocalDate birthDate,
            @Nullable Gender gender,
            @Nullable String notes,
            @Nullable String matricule,
            UUID establishmentId) {}

    public StudentCreated register(FamilyRegistrationRequest request) {
        return auditLog.guard(template(), () -> transactions.inTransaction(() -> registerInTransaction(request)));
    }

    public StudentCreated addSibling(UUID familyId, StudentInFamilyRequest request) {
        return auditLog.guard(
                template(),
                () -> transactions.inTransaction(() -> {
                    Family family = access.loadFamilyInTenant(familyId);
                    List<ApiProblem.FieldError> errors = new ArrayList<>();
                    StudentFields fields = studentFields(request.getStudent(), "student.", errors);
                    StudentRules.throwIfAny(errors);
                    checkStudentRights(fields);
                    checkDuplicates(fields, Boolean.TRUE.equals(request.getConfirmDuplicate()));
                    EnrollmentService.Target place =
                            place(fields, request.getStudent(), Boolean.TRUE.equals(request.getConfirmOverCapacity()));
                    String matricule = reserveMatricule(fields.matricule());
                    Student student = persistStudent(family.getId(), fields, matricule);
                    auditLog.record(studentCreated(student.getId()));
                    enrollments.enrollNow(student, place);
                    return created(student);
                }));
    }

    private StudentCreated registerInTransaction(FamilyRegistrationRequest request) {
        List<ApiProblem.FieldError> errors = new ArrayList<>();
        List<GuardianInput> inputs = request.getGuardians() == null ? List.of() : request.getGuardians();
        if (inputs.isEmpty() || inputs.size() > MAX_GUARDIANS) {
            errors.add(new ApiProblem.FieldError("guardians", ProblemCodes.VALIDATION_INVALID));
        } else if (inputs.stream()
                        .filter(input -> Boolean.TRUE.equals(input.getPrimary()))
                        .count()
                != 1) {
            errors.add(new ApiProblem.FieldError("guardians", ProblemCodes.FAMILY_PRIMARY_GUARDIAN_REQUIRED));
        }
        List<Guardian> guardians = new ArrayList<>();
        for (int i = 0; i < inputs.size(); i++) {
            guardians.add(guardian(inputs.get(i), "guardians[" + i + "].", errors));
        }
        String address = rules.address(request.getAddressText(), "addressText", errors);
        StudentFields fields = studentFields(request.getStudent(), "student.", errors);
        StudentRules.throwIfAny(errors);

        // the same phone twice in the request: 409 on the second index
        List<ApiProblem.FieldError> phoneConflicts = new ArrayList<>();
        Map<String, Integer> firstIndex = new HashMap<>();
        for (int i = 0; i < guardians.size(); i++) {
            String phone = guardians.get(i).getPhone();
            if (phone != null && firstIndex.putIfAbsent(phone, i) != null) {
                phoneConflicts.add(phoneField(i));
            }
        }
        if (!phoneConflicts.isEmpty()) {
            throw ApiProblemException.conflict(ProblemCodes.GUARDIAN_PHONE_IN_USE, phoneConflicts);
        }
        checkStudentRights(fields);
        // phones already used in the organization (AC-9): the code names no family
        List<String> phones = guardians.stream()
                .map(Guardian::getPhone)
                .filter(phone -> phone != null)
                .toList();
        if (!phones.isEmpty()) {
            for (Guardian used : guardianRepository.findByPhoneIn(phones)) {
                phoneConflicts.add(phoneField(firstIndex.get(used.getPhone())));
            }
        }
        if (!phoneConflicts.isEmpty()) {
            throw ApiProblemException.conflict(ProblemCodes.GUARDIAN_PHONE_IN_USE, phoneConflicts);
        }
        checkDuplicates(fields, Boolean.TRUE.equals(request.getConfirmDuplicate()));

        EnrollmentService.Target place =
                place(fields, request.getStudent(), Boolean.TRUE.equals(request.getConfirmOverCapacity()));
        String matricule = reserveMatricule(fields.matricule());
        Family family = familyRepository.saveAndFlush(
                Family.builder().addressText(address).build());
        for (Guardian guardian : guardians) {
            guardian.setFamilyId(family.getId());
        }
        try {
            guardianRepository.saveAllAndFlush(guardians);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_PHONE)) {
                throw ApiProblemException.conflict(
                        ProblemCodes.GUARDIAN_PHONE_IN_USE,
                        List.of(new ApiProblem.FieldError("guardians", ProblemCodes.GUARDIAN_PHONE_IN_USE)));
            }
            throw e;
        }
        Student student = persistStudent(family.getId(), fields, matricule);
        UUID tenantId = tenantContext.requireTenant();
        auditLog.record(AuditEntry.builder(FAMILY_CREATED)
                .tenantId(tenantId)
                .target(TARGET_FAMILY, family.getId())
                .context(TARGET_FAMILY, family.getId())
                .build());
        for (Guardian guardian : guardians) {
            auditLog.record(AuditEntry.builder(GUARDIAN_CREATED)
                    .tenantId(tenantId)
                    .target(TARGET_GUARDIAN, guardian.getId())
                    .context(TARGET_FAMILY, family.getId())
                    .build());
        }
        auditLog.record(studentCreated(student.getId()));
        enrollments.enrollNow(student, place);
        return created(student);
    }

    /** F-103 AC-5: level and class, checked and locked before the numbering. */
    private EnrollmentService.@Nullable Target place(StudentFields fields, StudentInput input, boolean confirmed) {
        return enrollments.resolveCurrent(
                fields.establishmentId(), input.getEnrollment(), "student.enrollment.", confirmed);
    }

    private Guardian guardian(GuardianInput input, String prefix, List<ApiProblem.FieldError> errors) {
        PersonNames names = rules.names(
                new PersonNames(
                        input.getLastNameFr(), input.getFirstNameFr(), input.getLastNameAr(), input.getFirstNameAr()),
                prefix,
                errors);
        GuardianRelationship relationship =
                rules.relationship(input.getRelationship(), prefix + "relationship", errors);
        int before = errors.size();
        String phone = rules.phone(input.getPhone(), prefix + "phone", errors);
        boolean primary = Boolean.TRUE.equals(input.getPrimary());
        if (primary && phone == null && errors.size() == before) {
            errors.add(new ApiProblem.FieldError(prefix + "phone", ProblemCodes.GUARDIAN_PHONE_REQUIRED_FOR_PRIMARY));
        }
        String secondPhone = rules.secondPhone(input.getSecondPhone(), phone, prefix, errors);
        String email = rules.email(input.getEmail(), prefix + "email", errors);
        Guardian guardian = Guardian.builder()
                .relationship(relationship)
                .phone(phone)
                .secondPhone(secondPhone)
                .email(email)
                .primary(primary)
                .build();
        guardian.setNames(names);
        return guardian;
    }

    StudentFields studentFields(@Nullable StudentInput input, String prefix, List<ApiProblem.FieldError> errors) {
        if (input == null) {
            errors.add(new ApiProblem.FieldError("student", ProblemCodes.VALIDATION_REQUIRED));
            return new StudentFields(new PersonNames(null, null, null, null), null, null, null, null, null);
        }
        PersonNames names = rules.names(
                new PersonNames(
                        input.getLastNameFr(), input.getFirstNameFr(), input.getLastNameAr(), input.getFirstNameAr()),
                prefix,
                errors);
        LocalDate birthDate = rules.birthDate(input.getBirthDate(), prefix + "birthDate", errors);
        String notes = rules.notes(input.getNotes(), prefix + "notes", errors);
        String matricule = rules.matricule(input.getMatricule(), prefix + "matricule", errors);
        if (input.getEstablishmentId() == null) {
            errors.add(new ApiProblem.FieldError(prefix + "establishmentId", ProblemCodes.VALIDATION_REQUIRED));
        }
        Gender gender = input.getGender() == null
                ? null
                : Gender.valueOf(input.getGender().name());
        return new StudentFields(names, birthDate, gender, notes, matricule, input.getEstablishmentId());
    }

    /** Establishment in the write scope (403 / 400), matricule only from OWNER/DIRECTOR (403). */
    private void checkStudentRights(StudentFields fields) {
        access.requireEstablishment(fields.establishmentId(), "student.establishmentId", StudentRoles.WRITE);
        if (fields.matricule() != null && !access.can(fields.establishmentId(), StudentRoles.MANAGE)) {
            throw StudentAccess.forbidden();
        }
    }

    /** AC-10: same birth date and same name key (FR or AR), any status, whole organization. */
    private void checkDuplicates(StudentFields fields, boolean confirmed) {
        if (confirmed || fields.birthDate() == null) {
            return;
        }
        Map<UUID, Student> matches = new LinkedHashMap<>();
        PersonNames names = fields.names();
        String keyFr = NameNormalizer.nameKey(names.lastNameFr(), names.firstNameFr());
        String keyAr = NameNormalizer.nameKey(names.lastNameAr(), names.firstNameAr());
        if (keyFr != null) {
            studentRepository
                    .findByBirthDateAndNameKeyFrOrderByCreatedAtAscIdAsc(fields.birthDate(), keyFr)
                    .forEach(student -> matches.put(student.getId(), student));
        }
        if (keyAr != null) {
            studentRepository
                    .findByBirthDateAndNameKeyArOrderByCreatedAtAscIdAsc(fields.birthDate(), keyAr)
                    .forEach(student -> matches.put(student.getId(), student));
        }
        if (matches.isEmpty()) {
            return;
        }
        EstablishmentScope readScope = access.readScope();
        var refs = views.establishments();
        List<DuplicateStudent> duplicates = matches.values().stream()
                .map(student -> StudentProjection.duplicate(student, readScope, refs))
                .toList();
        throw new ApiProblemException(
                HttpStatus.CONFLICT,
                ProblemCodes.STUDENT_POSSIBLE_DUPLICATE,
                "Possible duplicate student",
                List.of(),
                Map.of("duplicates", duplicates));
    }

    /** Typed (no numbering lock) or next automatic (numbering row locked until commit). */
    private String reserveMatricule(@Nullable String manual) {
        if (manual == null) {
            return sequencer.reserveNext();
        }
        if (!sequencer.reserveManual(manual, null)) {
            throw matriculeInUse();
        }
        return manual;
    }

    private Student persistStudent(UUID familyId, StudentFields fields, String matricule) {
        Student student = Student.builder()
                .familyId(familyId)
                .establishmentId(fields.establishmentId())
                .matricule(matricule)
                .birthDate(fields.birthDate())
                .gender(fields.gender())
                .notes(fields.notes())
                .build();
        student.setNames(fields.names());
        try {
            student = studentRepository.saveAndFlush(student);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_MATRICULE)) {
                throw matriculeInUse();
            }
            if (DataIntegrity.isForeignKeyViolation(e)) {
                throw ApiProblemException.notFound(ProblemCodes.FAMILY_NOT_FOUND);
            }
            throw e;
        }
        sequencer.bind(matricule, student.getId());
        return student;
    }

    static ApiProblemException matriculeInUse() {
        return ApiProblemException.conflict(
                ProblemCodes.STUDENT_MATRICULE_IN_USE,
                List.of(new ApiProblem.FieldError("student.matricule", ProblemCodes.STUDENT_MATRICULE_IN_USE)));
    }

    private AuditEntry template() {
        return AuditEntry.builder(STUDENT_CREATED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_STUDENT, null)
                .build();
    }

    private AuditEntry studentCreated(UUID studentId) {
        return template().withTargetId(studentId);
    }

    private static ApiProblem.FieldError phoneField(int index) {
        return new ApiProblem.FieldError("guardians[" + index + "].phone", ProblemCodes.GUARDIAN_PHONE_IN_USE);
    }

    private static StudentCreated created(Student student) {
        return new StudentCreated()
                .studentId(student.getId())
                .familyId(student.getFamilyId())
                .matricule(student.getMatricule());
    }
}
