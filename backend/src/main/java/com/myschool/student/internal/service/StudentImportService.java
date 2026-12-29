package com.myschool.student.internal.service;

import static com.myschool.student.StudentAuditActions.FAMILY_CREATED;
import static com.myschool.student.StudentAuditActions.FAMILY_DELETED;
import static com.myschool.student.StudentAuditActions.GUARDIAN_CREATED;
import static com.myschool.student.StudentAuditActions.GUARDIAN_DELETED;
import static com.myschool.student.StudentAuditActions.STUDENT_CREATED;
import static com.myschool.student.StudentAuditActions.STUDENT_DELETED;
import static com.myschool.student.StudentAuditActions.STUDENT_IMPORT_CREATED;
import static com.myschool.student.StudentAuditActions.STUDENT_IMPORT_UNDONE;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;
import static com.myschool.student.StudentAuditActions.TARGET_GUARDIAN;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT_IMPORT;

import com.myschool.api.model.StudentImportFamily;
import com.myschool.api.model.StudentImportGuardian;
import com.myschool.api.model.StudentImportPage;
import com.myschool.api.model.StudentImportPreview;
import com.myschool.api.model.StudentImportPreviewIgnoredRowsInner;
import com.myschool.api.model.StudentImportRequest;
import com.myschool.api.model.StudentImportRow;
import com.myschool.api.model.StudentImportStudent;
import com.myschool.identity.StaffDirectory;
import com.myschool.identity.StaffMember;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.OrganizationApi;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.excel.SheetReader;
import com.myschool.shared.excel.SheetRow;
import com.myschool.shared.excel.UnreadableSheetException;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.ReferenceProbe;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.text.PhoneNumbers;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.Gender;
import com.myschool.student.GuardianRelationship;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentStatus;
import com.myschool.student.internal.domain.Enrollment;
import com.myschool.student.internal.domain.EnrollmentRepository;
import com.myschool.student.internal.domain.Family;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.MatriculeSequencer;
import com.myschool.student.internal.domain.NameNormalizer;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentImport;
import com.myschool.student.internal.domain.StudentImportRepository;
import com.myschool.student.internal.domain.StudentRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.hibernate.Session;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

/**
 * Import of students and families from a school's Excel file (F-109, ADR-0016): read a file and answer
 * with its rows, save the corrected families all or nothing, list, undo. The file and its rows are never
 * stored nor logged.
 *
 * <p>Lock order of the save: level and class, then the matricule numbering (which also makes the imports of
 * one organization wait for each other, so that duplicates are checked against committed rows).
 */
@Service
@RequiredArgsConstructor
public class StudentImportService {

    static final int MAX_ROWS = 3_000;
    static final int MAX_STUDENTS = 3_000;
    static final int MAX_FILE_NAME = 200;
    static final int BATCH_SIZE = 100;

    private final StudentAccess access;
    private final StudentRules rules;
    private final FamilyLookupViews lookupViews;
    private final FamilyLookupRateLimiter rateLimiter;
    private final EnrollmentService enrollments;
    private final EnrollmentRepository enrollmentRepository;
    private final StudentImportRepository importRepository;
    private final FamilyRepository familyRepository;
    private final GuardianRepository guardianRepository;
    private final StudentRepository studentRepository;
    private final MatriculeSequencer sequencer;
    private final EstablishmentApi establishmentApi;
    private final OrganizationApi organizationApi;
    private final StaffDirectory staffDirectory;
    private final EntityManager entityManager;
    private final ReferenceProbe referenceProbe;
    private final AuditLog auditLog;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final Clock clock;

    // ---------------------------------------------------------------------------------- preview

    public StudentImportPreview preview(UUID establishmentId, @Nullable String fileName, byte[] file) {
        requireEstablishment(establishmentId);
        // the answer tells which phones are known (AC-8): same budget as the phone lookup
        rateLimiter.acquire(tenantContext.currentUserId().orElseThrow());
        StudentSheet sheet = StudentSheet.of(read(file));
        if (sheet == null) {
            throw fileError(ProblemCodes.IMPORT_NO_NAME_COLUMN);
        }
        if (sheet.students().isEmpty()) {
            throw fileError(ProblemCodes.IMPORT_EMPTY);
        }
        return transactions.readOnly(() -> {
            List<StudentSheet.Row> rows = sheet.students();
            Map<String, UUID> familyByPhone = familiesByPhone(rows.stream()
                    .flatMap(row -> row.phones().stream().limit(1))
                    .filter(PhoneNumbers::isE164)
                    .collect(Collectors.toSet()));
            var families = lookupViews.families(new HashSet<>(familyByPhone.values()));
            Existing existing = existing(
                    establishmentId,
                    familyByPhone.values(),
                    rows.stream()
                            .map(row -> key(row.name().lastName(), row.name().firstName()))
                            .toList());
            Set<String> seen = new HashSet<>();
            List<StudentImportRow> content = new ArrayList<>();
            for (StudentSheet.Row row : rows) {
                String studentKey = key(row.name().lastName(), row.name().firstName());
                String fatherKey = key(row.name().lastName(), row.name().father());
                UUID known = row.phones().isEmpty()
                        ? null
                        : familyByPhone.get(row.phones().getFirst());
                boolean twice = fatherKey != null && !seen.add(studentKey + "/" + fatherKey);
                content.add(new StudentImportRow()
                        .rowNumber(row.number())
                        .originalName(row.originalName())
                        .firstNameAr(row.name().firstName())
                        .fatherNameAr(row.name().father())
                        .lastNameAr(row.name().lastName())
                        .nameUncertain(row.name().uncertain())
                        .gender(
                                row.gender() == null
                                        ? null
                                        : com.myschool.api.model.Gender.fromValue(
                                                row.gender().name()))
                        .birthDate(row.birthDate())
                        .phones(row.phones())
                        .addressText(row.address())
                        .knownFamily(known == null ? null : families.get(known))
                        .possibleDuplicate(twice || existing.contains(studentKey, fatherKey, known)));
            }
            return new StudentImportPreview()
                    .fileName(fileName(fileName))
                    .rows(content)
                    .ignoredRows(sheet.ignored().stream()
                            .map(row -> new StudentImportPreviewIgnoredRowsInner()
                                    .rowNumber(row.number())
                                    .text(Objects.requireNonNullElse(row.cell(sheet.nameColumn()), "")))
                            .toList());
        });
    }

    private static List<SheetRow> read(byte[] file) {
        try {
            return SheetReader.read(file, MAX_ROWS);
        } catch (UnreadableSheetException e) {
            throw fileError(
                    switch (e.reason()) {
                        case NOT_XLSX -> ProblemCodes.IMPORT_NOT_XLSX;
                        case TOO_LARGE -> ProblemCodes.IMPORT_TOO_LARGE;
                        case TOO_MANY_ROWS -> ProblemCodes.IMPORT_TOO_MANY_ROWS;
                    });
        }
    }

    // ------------------------------------------------------------------------------------- save

    /** A checked family of the request. {@code guardian} is null when an existing family is joined. */
    private record NewFamily(
            int index,
            @Nullable UUID existingId,
            @Nullable Guardian guardian,
            @Nullable String address,
            List<NewStudent> students) {}

    private record NewStudent(
            int index,
            PersonNames names,
            @Nullable Gender gender,
            @Nullable LocalDate birthDate,
            boolean confirmed) {}

    public com.myschool.api.model.StudentImport create(UUID establishmentId, StudentImportRequest request) {
        return auditLog.guard(
                entry(STUDENT_IMPORT_CREATED, TARGET_STUDENT_IMPORT, null),
                () -> transactions.inTransaction(() -> {
                    requireEstablishment(establishmentId);
                    List<NewFamily> families = check(request);
                    int count =
                            families.stream().mapToInt(f -> f.students().size()).sum();
                    EnrollmentService.Target place = enrollments.resolveCurrent(
                            establishmentId,
                            request.getPlacement(),
                            "placement.",
                            Boolean.TRUE.equals(request.getConfirmOverCapacity()),
                            count);
                    List<String> matricules = sequencer.reserveBlock(count);
                    checkUnchanged(establishmentId, families);
                    return view(save(establishmentId, request, families, place, matricules), Map.of());
                }));
    }

    /** Field rules, and one new family per phone. */
    private List<NewFamily> check(StudentImportRequest request) {
        List<ApiProblem.FieldError> errors = new ArrayList<>();
        List<NewFamily> families = new ArrayList<>();
        Set<String> phones = new HashSet<>();
        List<StudentImportFamily> inputs = request.getFamilies() == null ? List.of() : request.getFamilies();
        int count = 0;
        for (int i = 0; i < inputs.size(); i++) {
            StudentImportFamily input = inputs.get(i);
            String prefix = "families[" + i + "].";
            Guardian guardian = null;
            if (input.getExistingFamilyId() == null) {
                guardian = guardian(input.getGuardian(), prefix + "guardian.", errors);
                if (guardian != null && guardian.getPhone() != null && !phones.add(guardian.getPhone())) {
                    errors.add(
                            new ApiProblem.FieldError(prefix + "guardian.phone", ProblemCodes.GUARDIAN_PHONE_IN_USE));
                }
            }
            String address = rules.address(input.getAddressText(), prefix + "addressText", errors);
            List<NewStudent> students = new ArrayList<>();
            List<StudentImportStudent> children = input.getStudents() == null ? List.of() : input.getStudents();
            for (int j = 0; j < children.size(); j++) {
                StudentImportStudent child = children.get(j);
                PersonNames names =
                        arabic(child.getLastNameAr(), child.getFirstNameAr(), prefix + "students[" + j + "].", errors);
                students.add(new NewStudent(
                        j,
                        names,
                        child.getGender() == null
                                ? null
                                : Gender.valueOf(child.getGender().name()),
                        rules.birthDate(child.getBirthDate(), prefix + "students[" + j + "].birthDate", errors),
                        Boolean.TRUE.equals(child.getConfirmDuplicate())));
            }
            count += students.size();
            families.add(new NewFamily(i, input.getExistingFamilyId(), guardian, address, students));
        }
        if (count == 0 || count > MAX_STUDENTS) {
            errors.add(new ApiProblem.FieldError("families", ProblemCodes.VALIDATION_INVALID));
        }
        StudentRules.throwIfAny(errors);
        return families;
    }

    private @Nullable Guardian guardian(
            @Nullable StudentImportGuardian input, String prefix, List<ApiProblem.FieldError> errors) {
        if (input == null) {
            errors.add(new ApiProblem.FieldError(prefix + "lastNameAr", ProblemCodes.VALIDATION_REQUIRED));
            return null;
        }
        PersonNames names = arabic(input.getLastNameAr(), input.getFirstNameAr(), prefix, errors);
        String phone = rules.phone(input.getPhone(), prefix + "phone", errors);
        String second = rules.phone(input.getSecondPhone(), prefix + "secondPhone", errors);
        Guardian guardian = Guardian.builder()
                .relationship(GuardianRelationship.FATHER)
                // a second number alone is the number
                .phone(phone == null ? second : phone)
                .secondPhone(phone == null || phone.equals(second) ? null : second)
                .primary(true)
                .build();
        guardian.setNames(names);
        return guardian;
    }

    private PersonNames arabic(
            @Nullable String last, @Nullable String first, String prefix, List<ApiProblem.FieldError> errors) {
        String cleanLast = NameNormalizer.cleanAr(last);
        String cleanFirst = NameNormalizer.cleanAr(first);
        if (cleanLast == null && cleanFirst == null) {
            errors.add(new ApiProblem.FieldError(prefix + "lastNameAr", ProblemCodes.VALIDATION_REQUIRED));
            return new PersonNames(null, null, null, null);
        }
        return rules.names(new PersonNames(null, null, cleanLast, cleanFirst), prefix, errors);
    }

    /** What the preview said may have changed: {@code 409 import.changed} with the fields concerned. */
    private void checkUnchanged(UUID establishmentId, List<NewFamily> families) {
        List<ApiProblem.FieldError> changes = new ArrayList<>();
        Map<String, UUID> used = familiesByPhone(families.stream()
                .map(NewFamily::guardian)
                .filter(Objects::nonNull)
                .map(Guardian::getPhone)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet()));
        Set<UUID> joined = families.stream()
                .map(NewFamily::existingId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Set<UUID> found = familyRepository.findIdsIn(joined.isEmpty() ? Set.of(new UUID(0, 0)) : joined);
        Existing existing = existing(
                establishmentId,
                joined,
                families.stream()
                        .flatMap(family -> family.students().stream())
                        .map(student -> key(student.names()))
                        .toList());
        for (NewFamily family : families) {
            String prefix = "families[" + family.index() + "].";
            Guardian guardian = family.guardian();
            if (guardian != null && guardian.getPhone() != null && used.containsKey(guardian.getPhone())) {
                changes.add(new ApiProblem.FieldError(prefix + "guardian.phone", ProblemCodes.GUARDIAN_PHONE_IN_USE));
            }
            if (family.existingId() != null && !found.contains(family.existingId())) {
                changes.add(new ApiProblem.FieldError(prefix + "existingFamilyId", ProblemCodes.FAMILY_NOT_FOUND));
            }
            String fatherKey = guardian == null ? null : key(guardian.getNames());
            for (NewStudent student : family.students()) {
                if (!student.confirmed() && existing.contains(key(student.names()), fatherKey, family.existingId())) {
                    changes.add(new ApiProblem.FieldError(
                            prefix + "students[" + student.index() + "]", ProblemCodes.STUDENT_POSSIBLE_DUPLICATE));
                }
            }
        }
        if (!changes.isEmpty()) {
            throw ApiProblemException.conflict(ProblemCodes.IMPORT_CHANGED, changes);
        }
    }

    private StudentImport save(
            UUID establishmentId,
            StudentImportRequest request,
            List<NewFamily> families,
            EnrollmentService.@Nullable Target place,
            List<String> matricules) {
        // thousands of rows: sent in batches, for this transaction only
        entityManager.unwrap(Session.class).setJdbcBatchSize(BATCH_SIZE);
        List<NewFamily> created =
                families.stream().filter(family -> family.guardian() != null).toList();
        StudentImport saved = importRepository.saveAndFlush(StudentImport.builder()
                .establishmentId(establishmentId)
                .fileName(fileName(request.getFileName()))
                .studentCount(matricules.size())
                .newFamilyCount(created.size())
                .joinedFamilyCount((int) families.stream()
                        .map(NewFamily::existingId)
                        .filter(Objects::nonNull)
                        .distinct()
                        .count())
                .withoutPhoneCount(created.stream()
                        .filter(family -> family.guardian().getPhone() == null)
                        .mapToInt(family -> family.students().size())
                        .sum())
                .withEnrollment(place != null)
                .build());
        List<AuditEntry> events = new ArrayList<>();
        events.add(entry(STUDENT_IMPORT_CREATED, TARGET_STUDENT_IMPORT, saved.getId()));

        List<Family> rows = familyRepository.saveAllAndFlush(created.stream()
                .map(family -> Family.builder()
                        .addressText(family.address())
                        .importId(saved.getId())
                        .build())
                .toList());
        Map<Integer, UUID> familyIds = new HashMap<>();
        List<Guardian> guardians = new ArrayList<>();
        for (int i = 0; i < created.size(); i++) {
            UUID familyId = rows.get(i).getId();
            familyIds.put(created.get(i).index(), familyId);
            Guardian guardian = created.get(i).guardian();
            guardian.setFamilyId(familyId);
            guardians.add(guardian);
            events.add(familyEntry(FAMILY_CREATED, TARGET_FAMILY, familyId, familyId));
        }
        try {
            guardianRepository.saveAllAndFlush(guardians);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e)) {
                // registered by hand between the check and here: the numbering lock does not cover guardians
                throw ApiProblemException.conflict(ProblemCodes.IMPORT_CHANGED);
            }
            throw e;
        }
        guardians.forEach(guardian ->
                events.add(familyEntry(GUARDIAN_CREATED, TARGET_GUARDIAN, guardian.getId(), guardian.getFamilyId())));

        List<Student> students = new ArrayList<>();
        for (NewFamily family : families) {
            for (NewStudent child : family.students()) {
                Student student = Student.builder()
                        .familyId(family.existingId() == null ? familyIds.get(family.index()) : family.existingId())
                        .establishmentId(establishmentId)
                        .matricule(matricules.get(students.size()))
                        .gender(child.gender())
                        .birthDate(child.birthDate())
                        .importId(saved.getId())
                        .build();
                student.setNames(child.names());
                students.add(student);
            }
        }
        studentRepository.saveAllAndFlush(students);
        sequencer.bindAll(students.stream().collect(Collectors.toMap(Student::getId, Student::getMatricule)));
        students.forEach(student -> events.add(entry(STUDENT_CREATED, TARGET_STUDENT, student.getId())));
        auditLog.recordAll(events);
        enrollments.enrollNow(students, place, null);
        return saved;
    }

    // ------------------------------------------------------------------------------------- list

    public StudentImportPage list(UUID establishmentId, int page, int size) {
        requireEstablishment(establishmentId);
        return transactions.readOnly(() -> {
            var imports = importRepository.findByEstablishmentIdOrderByCreatedAtDescIdDesc(
                    establishmentId, PageRequest.of(page, size));
            Map<UUID, StaffMember> staff = staffDirectory.describe(imports.getContent().stream()
                    .map(StudentImport::getCreatedBy)
                    .filter(Objects::nonNull)
                    .distinct()
                    .toList());
            return new StudentImportPage()
                    .content(imports.getContent().stream()
                            .map(item -> view(item, staff))
                            .toList())
                    .page(StudentSearchService.metadata(page, size, imports.getTotalElements()));
        });
    }

    private com.myschool.api.model.StudentImport view(StudentImport item, Map<UUID, StaffMember> staff) {
        StaffMember author = staff.get(item.getCreatedBy());
        return new com.myschool.api.model.StudentImport()
                .id(item.getId())
                .fileName(item.getFileName())
                .createdAt(StudentViews.offset(item.getCreatedAt()))
                .createdBy(author == null ? null : author.displayName())
                .studentCount(item.getStudentCount())
                .newFamilyCount(item.getNewFamilyCount())
                .joinedFamilyCount(item.getJoinedFamilyCount())
                .withoutPhoneCount(item.getWithoutPhoneCount())
                .undoneAt(StudentViews.offset(item.getUndoneAt()))
                .canUndo(item.getUndoneAt() == null
                        && access.can(item.getEstablishmentId(), StudentRoles.MANAGE)
                        && organizationApi
                                .findStatus(tenantContext.requireTenant())
                                .map(status -> status.isOpen())
                                .orElse(false));
    }

    // ------------------------------------------------------------------------------------- undo

    /** AC-12: deletes what the import created, unless anything happened to it since. */
    public com.myschool.api.model.StudentImport undo(UUID establishmentId, UUID importId) {
        return auditLog.guard(
                entry(STUDENT_IMPORT_UNDONE, TARGET_STUDENT_IMPORT, importId),
                () -> transactions.inTransaction(() -> {
                    requireEstablishment(establishmentId);
                    StudentImport item = importRepository
                            .findByIdAndEstablishmentId(importId, establishmentId)
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.IMPORT_NOT_FOUND));
                    entityManager.refresh(item, LockModeType.PESSIMISTIC_WRITE);
                    if (item.getUndoneAt() != null) {
                        throw ApiProblemException.conflict(ProblemCodes.IMPORT_ALREADY_UNDONE);
                    }
                    delete(item);
                    item.setUndoneAt(clock.instant());
                    item.setUndoneBy(tenantContext.currentUserId().orElse(null));
                    importRepository.saveAndFlush(item);
                    auditLog.record(entry(STUDENT_IMPORT_UNDONE, TARGET_STUDENT_IMPORT, importId));
                    return view(item, Map.of());
                }));
    }

    private void delete(StudentImport item) {
        List<Student> students = studentRepository.lockByImportId(item.getId());
        List<Family> families = familyRepository.lockByImportId(item.getId());
        Set<UUID> studentIds = students.stream().map(Student::getId).collect(Collectors.toSet());
        Set<UUID> familyIds = families.stream().map(Family::getId).collect(Collectors.toCollection(HashSet::new));
        List<Guardian> guardians = familyIds.isEmpty() ? List.of() : guardianRepository.findByFamilyIdIn(familyIds);
        List<Enrollment> placed = enrollmentRepository.findByStudentIdIn(studentIds);
        boolean unchanged = students.size() == item.getStudentCount()
                && families.size() == item.getNewFamilyCount()
                && guardians.size() == families.size()
                && students.stream().allMatch(s -> s.getVersion() == 0 && s.getStatus() == StudentStatus.ACTIVE)
                && families.stream().allMatch(f -> f.getVersion() == 0)
                && guardians.stream().allMatch(g -> g.getVersion() == 0)
                // no other child joined a family of the import
                && (familyIds.isEmpty()
                        || studentRepository.findByFamilyIdIn(familyIds).stream()
                                .allMatch(s -> studentIds.contains(s.getId())))
                && (item.isWithEnrollment()
                        ? placed.size() == students.size()
                                && placed.stream().allMatch(e -> e.getVersion() == 0 && e.getEndedOn() == null)
                        : placed.isEmpty());
        if (!unchanged) {
            throw ApiProblemException.conflict(ProblemCodes.IMPORT_CHANGED_SINCE);
        }
        try {
            removeEnrollments(placed);
            studentRepository.deleteAllInBatch(students);
            // a family with a payment is never deleted: it stays, without a student (F-105 AC-34, AC-36)
            Set<UUID> kept = referenceProbe.referenced("family", familyIds, StudentService.AGGREGATE_TABLES);
            guardians = guardians.stream()
                    .filter(g -> !kept.contains(g.getFamilyId()))
                    .toList();
            families = families.stream().filter(f -> !kept.contains(f.getId())).toList();
            familyIds.removeAll(kept);
            guardianRepository.deleteAllInBatch(guardians);
            familyRepository.deleteAllInBatch(families);
        } catch (DataIntegrityViolationException e) {
            // another table refers to one of them (attendance, marks…)
            throw DataIntegrity.inUseOr(e, ProblemCodes.IMPORT_CHANGED_SINCE);
        }
        List<AuditEntry> events = new ArrayList<>();
        studentIds.forEach(id -> events.add(entry(STUDENT_DELETED, TARGET_STUDENT, id)));
        guardians.forEach(g -> events.add(familyEntry(GUARDIAN_DELETED, TARGET_GUARDIAN, g.getId(), g.getFamilyId())));
        familyIds.forEach(id -> events.add(familyEntry(FAMILY_DELETED, TARGET_FAMILY, id, id)));
        auditLog.recordAll(events);
    }

    // ---------------------------------------------------------------------------------- helpers

    /** Fees changed or paid since (F-104 AC-39): for the user, the import changed. */
    private void removeEnrollments(List<Enrollment> placed) {
        try {
            enrollments.removeAll(placed);
        } catch (ApiProblemException e) {
            throw ProblemCodes.ENROLLMENT_IN_USE.equals(e.getCode())
                    ? ApiProblemException.conflict(ProblemCodes.IMPORT_CHANGED_SINCE)
                    : e;
        }
    }

    /** Students already saved who may be the same child as a row (AC-8). */
    private record Existing(Set<String> byFamily, Set<String> byFather) {

        boolean contains(@Nullable String studentKey, @Nullable String fatherKey, @Nullable UUID familyId) {
            return studentKey != null
                    && ((familyId != null && byFamily.contains(familyId + "/" + studentKey))
                            || (fatherKey != null && byFather.contains(fatherKey + "/" + studentKey)));
        }
    }

    /** Same Arabic name in a joined family, or in the establishment with a father of the same name. */
    private Existing existing(UUID establishmentId, Collection<UUID> familyIds, List<@Nullable String> keys) {
        List<String> wanted = keys.stream().filter(Objects::nonNull).distinct().toList();
        if (wanted.isEmpty()) {
            return new Existing(Set.of(), Set.of());
        }
        Set<UUID> joined = Set.copyOf(familyIds);
        List<Student> same = studentRepository.findByNameKeyArIn(wanted);
        Map<UUID, Guardian> fathers = same.isEmpty()
                ? Map.of()
                : guardianRepository
                        .findByFamilyIdIn(
                                same.stream().map(Student::getFamilyId).collect(Collectors.toSet()))
                        .stream()
                        .filter(Guardian::isPrimary)
                        .collect(Collectors.toMap(Guardian::getFamilyId, Function.identity()));
        Set<String> byFamily = new HashSet<>();
        Set<String> byFather = new HashSet<>();
        for (Student student : same) {
            if (joined.contains(student.getFamilyId())) {
                byFamily.add(student.getFamilyId() + "/" + student.getNameKeyAr());
            }
            Guardian father = fathers.get(student.getFamilyId());
            if (father != null && student.getEstablishmentId().equals(establishmentId)) {
                byFather.add(key(father.getNames()) + "/" + student.getNameKeyAr());
            }
        }
        return new Existing(byFamily, byFather);
    }

    private Map<String, UUID> familiesByPhone(Set<String> phones) {
        return phones.isEmpty()
                ? Map.of()
                : guardianRepository.findByPhoneIn(phones).stream()
                        .collect(Collectors.toMap(Guardian::getPhone, Guardian::getFamilyId));
    }

    private static @Nullable String key(PersonNames names) {
        return key(names.lastNameAr(), names.firstNameAr());
    }

    private static @Nullable String key(@Nullable String last, @Nullable String first) {
        return NameNormalizer.nameKey(last, first);
    }

    private void requireEstablishment(UUID establishmentId) {
        if (!establishmentApi.exists(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
    }

    private static FieldValidationException fileError(String code) {
        return new FieldValidationException("file", code);
    }

    /** The last path segment, without control characters, never blank. */
    private static String fileName(@Nullable String raw) {
        String name = raw == null ? "" : raw.substring(Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[\\p{Cntrl}\\p{Cf}]", "").strip();
        if (name.isEmpty()) {
            return "import.xlsx";
        }
        return name.length() <= MAX_FILE_NAME ? name : name.substring(0, MAX_FILE_NAME);
    }

    private AuditEntry entry(String action, String targetType, @Nullable UUID targetId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(targetType, targetId)
                .build();
    }

    private AuditEntry familyEntry(String action, String targetType, UUID targetId, UUID familyId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(targetType, targetId)
                .context(TARGET_FAMILY, familyId)
                .build();
    }
}
