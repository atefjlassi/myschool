package com.myschool.student.internal.service;

import static com.myschool.student.StudentAuditActions.FAMILY_DELETED;
import static com.myschool.student.StudentAuditActions.FAMILY_UPDATED;
import static com.myschool.student.StudentAuditActions.FAMILY_VIEWED;
import static com.myschool.student.StudentAuditActions.GUARDIAN_CREATED;
import static com.myschool.student.StudentAuditActions.GUARDIAN_DELETED;
import static com.myschool.student.StudentAuditActions.GUARDIAN_UPDATED;
import static com.myschool.student.StudentAuditActions.REASON_ADDRESS;
import static com.myschool.student.StudentAuditActions.REASON_PRIMARY_GUARDIAN;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;
import static com.myschool.student.StudentAuditActions.TARGET_GUARDIAN;

import com.myschool.api.model.FamilyDetail;
import com.myschool.api.model.FamilyLookupFamily;
import com.myschool.api.model.FamilyLookupGuardian;
import com.myschool.api.model.FamilyLookupResult;
import com.myschool.api.model.FamilyUpdateRequest;
import com.myschool.api.model.GuardianCreateRequest;
import com.myschool.api.model.GuardianUpdateRequest;
import com.myschool.api.model.PrimaryGuardianRequest;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.ReferenceProbe;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.text.PhoneNumbers;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.GuardianRelationship;
import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.Family;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * One family: detail (writes {@code family.viewed}), address, delete (OWNER, no student), guardians, and the
 * phone lookup (F-102 design 6.4, 6.8, 6.9). Guardian writes lock the family row and bump its version
 * (re-read {@code FOR UPDATE}, then {@code PESSIMISTIC_FORCE_INCREMENT}), which serializes the 1–4 guardians and single-primary rules.
 */
@Service
@RequiredArgsConstructor
public class FamilyService {

    private final StudentAccess access;
    private final StudentRules rules;
    private final StudentViews views;
    private final EnrollmentViews enrollmentViews;
    private final StudentService studentService;
    private final FamilyRepository familyRepository;
    private final GuardianRepository guardianRepository;
    private final StudentRepository studentRepository;
    private final ReferenceProbe referenceProbe;
    private final FamilyLookupRateLimiter rateLimiter;
    private final EntityManager entityManager;
    private final AuditLog auditLog;
    private final Transactions transactions;
    private final TenantContext tenantContext;

    /** AC-32: one {@code family.viewed} per call; a 404 writes nothing. */
    public FamilyDetail get(UUID familyId) {
        return transactions.inTransaction(() -> {
            Family family = access.loadReadableFamily(familyId);
            auditLog.record(familyEntry(FAMILY_VIEWED, familyId));
            return views.familyDetail(family);
        });
    }

    /** Household address (merge: absent = unchanged). */
    public FamilyDetail update(UUID familyId, FamilyUpdateRequest request, Set<String> present) {
        AuditEntry entry = familyEntry(FAMILY_UPDATED, familyId).withReason(REASON_ADDRESS);
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    Family family = access.loadWritableFamily(familyId, StudentRoles.WRITE);
                    entityManager.refresh(family, LockModeType.PESSIMISTIC_WRITE);
                    StudentService.checkVersion(family.getVersion(), request.getVersion());
                    if (present.contains("addressText")) {
                        List<ApiProblem.FieldError> errors = new ArrayList<>();
                        String address = rules.address(request.getAddressText(), "addressText", errors);
                        StudentRules.throwIfAny(errors);
                        family.setAddressText(address);
                    }
                    familyRepository.saveAndFlush(family);
                    auditLog.record(entry);
                    return views.familyDetail(family);
                }));
    }

    /** AC-23, Gate 1b: OWNER only (role gate), no student ({@code 409 family.inUse}), no reference. */
    public void delete(UUID familyId, Long version) {
        auditLog.guard(
                familyEntry(FAMILY_DELETED, familyId),
                () -> transactions.inTransaction(() -> {
                    Family family = access.loadWritableFamily(familyId, StudentRoles.OWNER);
                    entityManager.refresh(family, LockModeType.PESSIMISTIC_WRITE);
                    StudentService.checkVersion(family.getVersion(), version);
                    if (studentRepository.countByFamilyId(familyId) > 0
                            || referenceProbe.isReferenced("family", familyId, StudentService.AGGREGATE_TABLES)) {
                        throw ApiProblemException.conflict(ProblemCodes.FAMILY_IN_USE);
                    }
                    studentService.deleteFamily(family);
                    return null;
                }));
    }

    /** AC-13: a 5th guardian is {@code 409 family.guardianLimit}; new guardians are never primary. */
    public com.myschool.api.model.Guardian addGuardian(UUID familyId, GuardianCreateRequest request) {
        AuditEntry template = guardianEntry(GUARDIAN_CREATED, null, familyId);
        return auditLog.guard(
                template,
                () -> transactions.inTransaction(() -> {
                    lockForGuardianWrite(familyId);
                    if (guardianRepository.countByFamilyId(familyId) >= RegistrationService.MAX_GUARDIANS) {
                        throw ApiProblemException.conflict(ProblemCodes.FAMILY_GUARDIAN_LIMIT);
                    }
                    List<ApiProblem.FieldError> errors = new ArrayList<>();
                    PersonNames names = rules.names(
                            new PersonNames(
                                    request.getLastNameFr(),
                                    request.getFirstNameFr(),
                                    request.getLastNameAr(),
                                    request.getFirstNameAr()),
                            "",
                            errors);
                    GuardianRelationship relationship =
                            rules.relationship(request.getRelationship(), "relationship", errors);
                    String phone = rules.phone(request.getPhone(), "phone", errors);
                    String email = rules.email(request.getEmail(), "email", errors);
                    StudentRules.throwIfAny(errors);
                    checkPhoneFree(phone, null);
                    Guardian guardian = Guardian.builder()
                            .familyId(familyId)
                            .relationship(relationship)
                            .phone(phone)
                            .email(email)
                            .primary(false)
                            .build();
                    guardian.setNames(names);
                    guardian = saveGuardian(guardian);
                    auditLog.record(template.withTargetId(guardian.getId()));
                    return StudentViews.guardian(guardian);
                }));
    }

    /** AC-16, AC-21: merge; the primary's phone cannot be cleared; {@code primary} is not editable here. */
    public com.myschool.api.model.Guardian updateGuardian(
            UUID familyId, UUID guardianId, GuardianUpdateRequest request, Set<String> present) {
        AuditEntry entry = guardianEntry(GUARDIAN_UPDATED, guardianId, familyId);
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    lockForGuardianWrite(familyId);
                    Guardian guardian = guardian(familyId, guardianId);
                    StudentService.checkVersion(guardian.getVersion(), request.getVersion());
                    List<ApiProblem.FieldError> errors = new ArrayList<>();
                    PersonNames current = guardian.getNames();
                    PersonNames names = rules.names(
                            new PersonNames(
                                    present.contains("lastNameFr") ? request.getLastNameFr() : current.lastNameFr(),
                                    present.contains("firstNameFr") ? request.getFirstNameFr() : current.firstNameFr(),
                                    present.contains("lastNameAr") ? request.getLastNameAr() : current.lastNameAr(),
                                    present.contains("firstNameAr") ? request.getFirstNameAr() : current.firstNameAr()),
                            "",
                            errors);
                    GuardianRelationship relationship = present.contains("relationship")
                            ? rules.relationship(request.getRelationship(), "relationship", errors)
                            : guardian.getRelationship();
                    String phone = guardian.getPhone();
                    if (present.contains("phone")) {
                        int before = errors.size();
                        phone = rules.phone(request.getPhone(), "phone", errors);
                        if (phone == null && guardian.isPrimary() && errors.size() == before) {
                            errors.add(new ApiProblem.FieldError(
                                    "phone", ProblemCodes.GUARDIAN_PHONE_REQUIRED_FOR_PRIMARY));
                        }
                    }
                    String email = present.contains("email")
                            ? rules.email(request.getEmail(), "email", errors)
                            : guardian.getEmail();
                    StudentRules.throwIfAny(errors);
                    checkPhoneFree(phone, guardianId);
                    guardian.setNames(names);
                    guardian.setRelationship(relationship);
                    guardian.setPhone(phone);
                    guardian.setEmail(email);
                    guardian = saveGuardian(guardian);
                    auditLog.record(entry);
                    return StudentViews.guardian(guardian);
                }));
    }

    /** AC-14: the previous primary loses the flag in the same transaction; the new one needs a phone. */
    public FamilyDetail setPrimaryGuardian(UUID familyId, PrimaryGuardianRequest request) {
        AuditEntry entry = familyEntry(FAMILY_UPDATED, familyId).withReason(REASON_PRIMARY_GUARDIAN);
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    Family family = access.loadWritableFamily(familyId, StudentRoles.WRITE);
                    entityManager.refresh(family, LockModeType.PESSIMISTIC_WRITE);
                    StudentService.checkVersion(family.getVersion(), request.getVersion());
                    entityManager.lock(family, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
                    Guardian target = guardian(familyId, request.getGuardianId());
                    if (target.getPhone() == null) {
                        throw new FieldValidationException(
                                "guardianId", ProblemCodes.GUARDIAN_PHONE_REQUIRED_FOR_PRIMARY);
                    }
                    if (!target.isPrimary()) {
                        for (Guardian other :
                                guardianRepository.findByFamilyIdOrderByPrimaryDescCreatedAtAscIdAsc(familyId)) {
                            if (other.isPrimary()) {
                                other.setPrimary(false);
                            }
                        }
                        // the partial unique index is not deferrable: clear first, then set
                        guardianRepository.flush();
                        target.setPrimary(true);
                        guardianRepository.flush();
                    }
                    auditLog.record(entry);
                    return views.familyDetail(family);
                }));
    }

    /** AC-15: the primary (or only) guardian cannot be removed; others are hard-deleted. */
    public void removeGuardian(UUID familyId, UUID guardianId, Long version) {
        AuditEntry entry = guardianEntry(GUARDIAN_DELETED, guardianId, familyId);
        auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    lockForGuardianWrite(familyId);
                    Guardian guardian = guardian(familyId, guardianId);
                    StudentService.checkVersion(guardian.getVersion(), version);
                    if (guardian.isPrimary() || guardianRepository.countByFamilyId(familyId) <= 1) {
                        throw ApiProblemException.conflict(ProblemCodes.GUARDIAN_CANNOT_REMOVE_PRIMARY);
                    }
                    guardianRepository.delete(guardian);
                    guardianRepository.flush();
                    auditLog.record(entry);
                    return null;
                }));
    }

    /**
     * AC-8, Gate 2 Q6: the family owning {@code rawPhone} in the active organization. Phones and emails only
     * when the family is visible; children projected. Rate-limited per user; writes nothing.
     */
    public FamilyLookupResult lookup(String rawPhone) {
        rateLimiter.acquire(tenantContext.currentUserId().orElseThrow());
        Optional<String> phone = PhoneNumbers.normalize(rawPhone);
        if (phone.isEmpty()) {
            throw new ApiProblemException(HttpStatus.BAD_REQUEST, ProblemCodes.PHONE_INVALID, "Invalid phone");
        }
        return transactions.readOnly(() -> {
            Optional<Guardian> owner = guardianRepository.findByPhone(phone.get());
            if (owner.isEmpty()) {
                return new FamilyLookupResult().found(false);
            }
            UUID familyId = owner.get().getFamilyId();
            EstablishmentScope readScope = access.readScope();
            List<Student> children = studentRepository.findByFamilyIdOrderByCreatedAtAscIdAsc(familyId);
            boolean visible = StudentAccess.visible(
                    readScope,
                    children.stream().map(Student::getEstablishmentId).toList());
            var refs = views.establishments();
            var enrollments = enrollmentViews.current(
                    children.stream().map(Student::getId).toList());
            List<FamilyLookupGuardian> guardians =
                    guardianRepository.findByFamilyIdOrderByPrimaryDescCreatedAtAscIdAsc(familyId).stream()
                            .map(guardian -> {
                                PersonNames names = guardian.getNames();
                                return new FamilyLookupGuardian()
                                        .lastNameFr(names.lastNameFr())
                                        .firstNameFr(names.firstNameFr())
                                        .lastNameAr(names.lastNameAr())
                                        .firstNameAr(names.firstNameAr())
                                        .relationship(com.myschool.api.model.GuardianRelationship.fromValue(
                                                guardian.getRelationship().name()))
                                        .primary(guardian.isPrimary())
                                        .phone(visible ? guardian.getPhone() : null)
                                        .email(visible ? guardian.getEmail() : null);
                            })
                            .toList();
            return new FamilyLookupResult()
                    .found(true)
                    .family(new FamilyLookupFamily()
                            .id(familyId)
                            .visible(visible)
                            .guardians(guardians)
                            .children(children.stream()
                                    .map(child -> StudentProjection.related(child, readScope, refs, enrollments))
                                    .toList()));
        });
    }

    // ------------------------------------------------------------------------------------ helpers

    /** Family visible + writable (rule 11), row locked and its version bumped (design 6.8). */
    private Family lockForGuardianWrite(UUID familyId) {
        Family family = access.loadWritableFamily(familyId, StudentRoles.WRITE);
        // re-read under the row lock (a waiting writer sees the committed version), then bump the version
        entityManager.refresh(family, LockModeType.PESSIMISTIC_WRITE);
        entityManager.lock(family, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        return family;
    }

    private Guardian guardian(UUID familyId, UUID guardianId) {
        return guardianRepository
                .findByIdAndFamilyId(guardianId, familyId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.GUARDIAN_NOT_FOUND));
    }

    private void checkPhoneFree(String phone, UUID guardianId) {
        if (phone == null) {
            return;
        }
        guardianRepository.findByPhone(phone).ifPresent(other -> {
            if (!other.getId().equals(guardianId)) {
                throw phoneInUse();
            }
        });
    }

    private Guardian saveGuardian(Guardian guardian) {
        try {
            return guardianRepository.saveAndFlush(guardian);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, RegistrationService.UNIQUE_PHONE)) {
                throw phoneInUse();
            }
            throw e;
        }
    }

    private static ApiProblemException phoneInUse() {
        return ApiProblemException.conflict(
                ProblemCodes.GUARDIAN_PHONE_IN_USE,
                List.of(new ApiProblem.FieldError("phone", ProblemCodes.GUARDIAN_PHONE_IN_USE)));
    }

    private AuditEntry familyEntry(String action, UUID familyId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_FAMILY, familyId)
                .context(TARGET_FAMILY, familyId)
                .build();
    }

    private AuditEntry guardianEntry(String action, UUID guardianId, UUID familyId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_GUARDIAN, guardianId)
                .context(TARGET_FAMILY, familyId)
                .build();
    }
}
