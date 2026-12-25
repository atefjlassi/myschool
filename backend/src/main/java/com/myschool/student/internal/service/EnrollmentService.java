package com.myschool.student.internal.service;

import static com.myschool.student.StudentAuditActions.ENROLLMENT_CANCELLED;
import static com.myschool.student.StudentAuditActions.ENROLLMENT_CREATED;
import static com.myschool.student.StudentAuditActions.ENROLLMENT_ENDED;
import static com.myschool.student.StudentAuditActions.ENROLLMENT_PLACEMENT_CHANGED;
import static com.myschool.student.StudentAuditActions.ENROLLMENT_REOPENED;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.ClassStudentsRequest;
import com.myschool.api.model.EnrollmentCreateRequest;
import com.myschool.api.model.EnrollmentList;
import com.myschool.api.model.PaidInstallmentsChoice;
import com.myschool.api.model.PlacementChangeRequest;
import com.myschool.api.model.PlacementInput;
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
import com.myschool.student.EnrollmentLifecycle;
import com.myschool.student.EnrollmentLifecycle.Arrival;
import com.myschool.student.EnrollmentLifecycle.Key;
import com.myschool.student.EnrollmentLifecycle.LevelChange;
import com.myschool.student.PaidInstallments;
import com.myschool.student.StudentStatus;
import com.myschool.student.internal.domain.Enrollment;
import com.myschool.student.internal.domain.EnrollmentEndReason;
import com.myschool.student.internal.domain.EnrollmentPlacement;
import com.myschool.student.internal.domain.EnrollmentPlacementRepository;
import com.myschool.student.internal.domain.EnrollmentRepository;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Enrollment of students (F-103): enroll, change the level or class with a date, cancel, put several
 * students in a class; and what archiving, restoring or moving a student does to it (AC-10..AC-12).
 *
 * <p>Lock order of every write: level, class, then (registration) the matricule numbering, then students by
 * id. The class lock makes the capacity check exact and excludes a concurrent deactivation (AC-17); the
 * student lock serialises the placements of one student.
 */
@Service
@RequiredArgsConstructor
public class EnrollmentService {

    static final String UNIQUE_YEAR = "uq_enrollment_student_year";
    static final Set<String> AGGREGATE_TABLES = Set.of("enrollment_placement");

    private final StudentAccess access;
    private final StudentRules rules;
    private final EnrollmentViews views;
    private final StudentRepository studentRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final EnrollmentPlacementRepository placementRepository;
    private final AcademicStructureApi academic;
    private final ReferenceProbe referenceProbe;
    private final EntityManager entityManager;
    private final AuditLog auditLog;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    /** What depends on enrollments in other modules (F-104 fees, ADR-0017). */
    private final List<EnrollmentLifecycle> lifecycles;

    /** A level and an optional class, checked and locked. */
    record Target(
            AcademicYearRef year,
            OfferedLevelRef level,
            @Nullable ClassRef schoolClass) {}

    // ------------------------------------------------------------------------------- endpoints

    public EnrollmentList list(UUID studentId) {
        return transactions.readOnly(() -> views.list(access.loadReadable(studentId)));
    }

    /** AC-1..AC-4, AC-6. */
    public com.myschool.api.model.Enrollment enroll(UUID studentId, EnrollmentCreateRequest request) {
        return write(ENROLLMENT_CREATED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.WRITE);
            AcademicYearRef year = academic.findYear(request.getAcademicYearId())
                    .filter(y -> y.establishmentId().equals(student.getEstablishmentId()))
                    .orElseThrow(() -> new FieldValidationException("academicYearId", ProblemCodes.VALIDATION_INVALID));
            requireOpen(year);
            Target target = resolve(year, request.getOfferedLevelId(), request.getSchoolClassId(), "");
            LocalDate from = fromDate(year, request.getFromDate());
            lockActive(student, year.establishmentId());
            checkCapacity(target.schoolClass(), 1, Boolean.TRUE.equals(request.getConfirmOverCapacity()));
            Enrollment enrollment = create(student, target, from);
            arrived(enrollment, target, from);
            auditLog.record(entry(ENROLLMENT_CREATED, studentId));
            return views.enrollment(enrollment, student);
        });
    }

    /** AC-8: the current placement ends the day before; the same day, it is replaced. */
    public com.myschool.api.model.Enrollment changePlacement(
            UUID studentId, UUID enrollmentId, PlacementChangeRequest request) {
        return write(ENROLLMENT_PLACEMENT_CHANGED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.WRITE);
            Enrollment enrollment = load(student, enrollmentId);
            AcademicYearRef year =
                    academic.findYear(enrollment.getAcademicYearId()).orElseThrow();
            requireOpen(year);
            Target target = resolve(year, request.getOfferedLevelId(), request.getSchoolClassId(), "");
            LocalDate from = fromDate(year, request.getFromDate());
            requireMayChooseFees(enrollment, request);
            PaidInstallments paid = paidChoice(request.getPaidInstallmentsChoice(), enrollment.getEstablishmentId());
            lockActive(student, enrollment.getEstablishmentId());
            entityManager.refresh(enrollment);
            StudentService.checkVersion(enrollment.getVersion(), request.getVersion());
            if (enrollment.getEndedOn() != null) {
                throw ApiProblemException.conflict(ProblemCodes.ENROLLMENT_ENDED);
            }
            EnrollmentPlacement current = latest(enrollment);
            if (samePlace(current, target)) {
                throw new FieldValidationException("schoolClassId", ProblemCodes.VALIDATION_INVALID);
            }
            checkCapacity(target.schoolClass(), 1, Boolean.TRUE.equals(request.getConfirmOverCapacity()));
            UUID previousLevel = current.getOfferedLevelId();
            boolean newLevel = !previousLevel.equals(target.level().id());
            place(enrollment, target, from);
            entityManager.lock(enrollment, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
            if (newLevel) {
                LevelChange change = new LevelChange(
                        key(enrollment),
                        previousLevel,
                        target.level().id(),
                        from,
                        feesFrom(year, request.getFeesFromMonth()),
                        request.getOnceFeeIds() == null ? Set.of() : Set.copyOf(request.getOnceFeeIds()));
                lifecycles.forEach(lifecycle -> lifecycle.levelChanged(change, paid));
            }
            auditLog.record(entry(ENROLLMENT_PLACEMENT_CHANGED, studentId));
            return views.enrollment(enrollment, student);
        });
    }

    /** AC-9: for mistakes; refused once another record depends on the enrollment. */
    public void cancel(UUID studentId, UUID enrollmentId, Long version) {
        write(ENROLLMENT_CANCELLED, studentId, () -> {
            Student student = access.loadWritable(studentId, StudentRoles.WRITE);
            Enrollment enrollment = load(student, enrollmentId);
            requireOpen(academic.findYear(enrollment.getAcademicYearId()).orElseThrow());
            entityManager.refresh(student, LockModeType.PESSIMISTIC_WRITE);
            if (student.getStatus() != StudentStatus.ACTIVE) {
                throw ApiProblemException.conflict(ProblemCodes.STUDENT_INVALID_STATUS);
            }
            entityManager.refresh(enrollment);
            StudentService.checkVersion(enrollment.getVersion(), version);
            remove(enrollment, null, PaidInstallments.LATER);
            auditLog.record(entry(ENROLLMENT_CANCELLED, studentId));
            return null;
        });
    }

    /** AC-16: students without a class at this level, or not enrolled in the year; all or none. */
    public com.myschool.api.model.ClassOverviewClass addStudents(
            UUID establishmentId, UUID academicYearId, UUID schoolClassId, ClassStudentsRequest request) {
        return auditLog.guard(
                entry(ENROLLMENT_CREATED, null),
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = views.requireYear(establishmentId, academicYearId);
                    ClassRef known = academic.findClass(schoolClassId)
                            .filter(c -> c.academicYearId().equals(academicYearId))
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND));
                    requireOpen(year);
                    Target target = resolve(year, known.offeredLevelId(), schoolClassId, "");
                    LocalDate from = fromDate(year, request.getFromDate());
                    List<UUID> ids = List.copyOf(new LinkedHashSet<>(request.getStudentIds()));
                    Map<UUID, Student> students = studentRepository.lockAllByIdIn(ids).stream()
                            .collect(Collectors.toMap(Student::getId, Function.identity()));
                    Map<UUID, Enrollment> enrollments =
                            enrollmentRepository.findByStudentIdInAndAcademicYearId(ids, academicYearId).stream()
                                    .collect(Collectors.toMap(Enrollment::getStudentId, Function.identity()));
                    List<ApiProblem.FieldError> errors = new ArrayList<>();
                    for (int i = 0; i < ids.size(); i++) {
                        Student student = students.get(ids.get(i));
                        if (student == null
                                || student.getStatus() != StudentStatus.ACTIVE
                                || !student.getEstablishmentId().equals(establishmentId)
                                || !candidate(enrollments.get(ids.get(i)), target)) {
                            errors.add(new ApiProblem.FieldError(
                                    "studentIds[" + i + "]", ProblemCodes.ENROLLMENT_NOT_CANDIDATE));
                        }
                    }
                    StudentRules.throwIfAny(errors);
                    checkCapacity(
                            target.schoolClass(), ids.size(), Boolean.TRUE.equals(request.getConfirmOverCapacity()));
                    List<Arrival> arrivals = new ArrayList<>();
                    for (UUID id : ids) {
                        Enrollment enrollment = enrollments.get(id);
                        if (enrollment != null && enrollment.getEndedOn() == null) {
                            place(enrollment, target, from);
                            entityManager.lock(enrollment, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
                            auditLog.record(entry(ENROLLMENT_PLACEMENT_CHANGED, id));
                        } else {
                            arrivals.add(arrival(create(students.get(id), target, from), target, from));
                            auditLog.record(entry(ENROLLMENT_CREATED, id));
                        }
                    }
                    notifyArrivals(arrivals);
                    return views.overviewClass(target.schoolClass());
                }));
    }

    // --------------------------------------------------------------- registration (AC-5) and move

    /**
     * Checks the level and class typed in a registration or a move, in the current year of the
     * establishment, and locks them. Call before the matricule numbering lock; errors go to {@code prefix}.
     */
    @Nullable
    Target resolveCurrent(UUID establishmentId, @Nullable PlacementInput input, String prefix, boolean confirmed) {
        return resolveCurrent(establishmentId, input, prefix, confirmed, 1);
    }

    /** The same for {@code added} students at once (F-109). */
    @Nullable
    Target resolveCurrent(
            UUID establishmentId, @Nullable PlacementInput input, String prefix, boolean confirmed, int added) {
        if (input == null) {
            return null;
        }
        AcademicYearRef year = academic.currentYear(establishmentId, rules.today())
                .filter(y -> !y.endDate().isBefore(rules.today()))
                .orElseThrow(() ->
                        new FieldValidationException(prefix + "offeredLevelId", ProblemCodes.ENROLLMENT_LEVEL_INVALID));
        Target target = resolve(year, input.getOfferedLevelId(), input.getSchoolClassId(), prefix);
        checkCapacity(target.schoolClass(), added, confirmed);
        return target;
    }

    /** Enrolls a student just created or moved, from today (or the first day of a year not started). */
    void enrollNow(Student student, @Nullable Target target) {
        enrollNow(List.of(student), target, null);
    }

    /**
     * The same for several students at the same place (F-109).
     *
     * @param movedChargingRegistration null = a new student; otherwise moved from another establishment, with or
     *     without the registration fee (F-104 AC-35)
     */
    void enrollNow(List<Student> students, @Nullable Target target, @Nullable Boolean movedChargingRegistration) {
        if (target == null) {
            return;
        }
        LocalDate from = fromDate(target.year(), null);
        List<Arrival> arrivals = new ArrayList<>();
        for (Student student : students) {
            Enrollment enrollment = create(student, target, from);
            arrivals.add(
                    movedChargingRegistration == null
                            ? arrival(enrollment, target, from)
                            : new Arrival(
                                    key(enrollment),
                                    target.level().id(),
                                    from,
                                    rules.today().minusDays(1),
                                    movedChargingRegistration));
            auditLog.record(entry(ENROLLMENT_CREATED, student.getId()));
        }
        notifyArrivals(arrivals);
    }

    private void arrived(Enrollment enrollment, Target target, LocalDate from) {
        notifyArrivals(List.of(arrival(enrollment, target, from)));
    }

    private void notifyArrivals(List<Arrival> arrivals) {
        if (!arrivals.isEmpty()) {
            lifecycles.forEach(lifecycle -> lifecycle.enrolled(arrivals));
        }
    }

    /** A level chosen some time after a move is still the end of that move (F-104 AC-35). */
    private Arrival arrival(Enrollment enrollment, Target target, LocalDate from) {
        LocalDate leftOn = leftAnotherSchoolOn(enrollment.getStudentId(), target.year());
        return new Arrival(key(enrollment), target.level().id(), from, leftOn, leftOn == null);
    }

    private @Nullable LocalDate leftAnotherSchoolOn(UUID studentId, AcademicYearRef year) {
        return enrollmentRepository.findByStudentId(studentId).stream()
                .filter(other -> other.getEndReason() == EnrollmentEndReason.ESTABLISHMENT_CHANGED
                        && other.getEndedOn() != null
                        && !other.getEstablishmentId().equals(year.establishmentId()))
                .filter(other -> academic.findYear(other.getAcademicYearId())
                        .filter(known -> !known.endDate().isBefore(year.startDate())
                                && !known.startDate().isAfter(year.endDate()))
                        .isPresent())
                .map(Enrollment::getEndedOn)
                .max(Comparator.naturalOrder())
                .orElse(null);
    }

    private static Key key(Enrollment enrollment) {
        return new Key(enrollment.getStudentId(), enrollment.getEstablishmentId(), enrollment.getAcademicYearId());
    }

    /** F-104 AC-33, AC-34: an earlier month and fees charged once are for OWNER and DIRECTOR. */
    private void requireMayChooseFees(Enrollment enrollment, PlacementChangeRequest request) {
        boolean chooses = request.getFeesFromMonth() != null
                || request.getOnceFeeIds() != null && !request.getOnceFeeIds().isEmpty();
        if (chooses && !access.can(enrollment.getEstablishmentId(), StudentRoles.MANAGE)) {
            throw StudentAccess.forbidden();
        }
    }

    /** F-105 AC-30: LATER by default; the two others are for OWNER and DIRECTOR. */
    PaidInstallments paidChoice(@Nullable PaidInstallmentsChoice choice, UUID establishmentId) {
        PaidInstallments paid = choice == null ? PaidInstallments.LATER : PaidInstallments.valueOf(choice.name());
        if (paid != PaidInstallments.LATER && !access.can(establishmentId, StudentRoles.MANAGE)) {
            throw StudentAccess.forbidden();
        }
        return paid;
    }

    private static @Nullable LocalDate feesFrom(AcademicYearRef year, @Nullable String month) {
        if (month == null) {
            return null;
        }
        LocalDate first = YearMonth.parse(month).atDay(1);
        if (first.isBefore(year.startDate().withDayOfMonth(1)) || first.isAfter(year.endDate())) {
            throw new FieldValidationException("feesFromMonth", ProblemCodes.FEE_MONTH_INVALID);
        }
        return first;
    }

    /** Undo of an import (F-109 AC-12): the enrollments it made, checked unchanged by the caller. */
    void removeAll(List<Enrollment> enrollments) {
        if (enrollments.isEmpty()) {
            return;
        }
        beforeRemoved(enrollments, null, PaidInstallments.LATER);
        placementRepository.deleteAllInBatch(placementRepository.findByEnrollmentIdIn(
                enrollments.stream().map(Enrollment::getId).toList()));
        enrollmentRepository.deleteAllInBatch(enrollments);
    }

    // ----------------------------------------------------------- archive, restore, move (AC-10..12)

    /** AC-10: the running year ends on the archive date, later years are cancelled. */
    void onArchive(Student student, LocalDate archivedOn, PaidInstallments paid) {
        endOpen(student, archivedOn, EnrollmentEndReason.ARCHIVED, paid);
    }

    /** F-104 AC-36, after the student was saved in the new family. */
    void onFamilyChange(Student student, UUID previousFamilyId) {
        lifecycles.forEach(lifecycle -> lifecycle.familyChanged(student.getId(), previousFamilyId));
    }

    /** AC-12: past years stay in the establishment where they took place. */
    void onEstablishmentChange(Student student, PaidInstallments paid) {
        endOpen(student, rules.today().minusDays(1), EnrollmentEndReason.ESTABLISHMENT_CHANGED, paid);
    }

    /** Locks the levels and classes {@link #onRestore} may need, before the student's row is updated. */
    void lockForRestore(UUID studentId) {
        for (Enrollment enrollment : enrollmentRepository.findByStudentId(studentId)) {
            EnrollmentPlacement last = latest(enrollment);
            if (enrollment.getEndReason() == EnrollmentEndReason.ARCHIVED) {
                academic.lockOfferedLevel(last.getOfferedLevelId());
                if (last.getSchoolClassId() != null) {
                    academic.lockClass(last.getSchoolClassId());
                }
            }
        }
    }

    /** AC-11: same enrollment and class when the year still runs; without a class if it was deactivated. */
    void onRestore(Student student) {
        LocalDate today = rules.today();
        for (Enrollment enrollment : enrollmentRepository.findByStudentId(student.getId())) {
            AcademicYearRef year =
                    academic.findYear(enrollment.getAcademicYearId()).orElseThrow();
            if (enrollment.getEndReason() != EnrollmentEndReason.ARCHIVED
                    || year.endDate().isBefore(today)
                    || !enrollment.getEstablishmentId().equals(student.getEstablishmentId())) {
                continue;
            }
            EnrollmentPlacement last = latest(enrollment);
            OfferedLevelRef level =
                    academic.lockOfferedLevel(last.getOfferedLevelId()).orElseThrow();
            if (!level.active()) {
                continue; // the level was closed meanwhile: not enrolled, a level is chosen again
            }
            ClassRef schoolClass = last.getSchoolClassId() == null
                    ? null
                    : academic.lockClass(last.getSchoolClassId())
                            .filter(ClassRef::active)
                            .orElse(null);
            reopen(enrollment);
            Target target = new Target(year, level, schoolClass);
            LocalDate from = max(today, enrollment.getEnrolledOn());
            place(enrollment, target, from);
            arrived(enrollment, target, from);
            auditLog.record(entry(ENROLLMENT_REOPENED, student.getId()));
        }
    }

    private void endOpen(Student student, LocalDate lastDay, EnrollmentEndReason reason, PaidInstallments paid) {
        LocalDate today = rules.today();
        for (Enrollment enrollment : enrollmentRepository.findByStudentId(student.getId())) {
            AcademicYearRef year =
                    academic.findYear(enrollment.getAcademicYearId()).orElseThrow();
            if (enrollment.getEndedOn() != null || year.endDate().isBefore(today)) {
                continue; // already ended, or a past year: a fact
            }
            if (year.startDate().isAfter(today)) {
                remove(enrollment, lastDay, paid);
                auditLog.record(entry(ENROLLMENT_CANCELLED, student.getId()));
                continue;
            }
            EnrollmentPlacement last = latest(enrollment);
            LocalDate end = lastDay;
            if (reason == EnrollmentEndReason.ARCHIVED) {
                // archived with a date before the last change of class: that placement keeps one day
                end = max(lastDay, last.getFromDate());
            } else if (last.getFromDate().isAfter(end)) {
                // placed today, moved today: that placement never was
                placementRepository.delete(last);
                placementRepository.flush();
                last = latestOrNull(enrollment);
                if (last == null) {
                    beforeRemoved(List.of(enrollment), lastDay, paid);
                    enrollmentRepository.delete(enrollment);
                    enrollmentRepository.flush();
                    auditLog.record(entry(ENROLLMENT_CANCELLED, student.getId()));
                    continue;
                }
            }
            last.setToDate(end);
            placementRepository.saveAndFlush(last);
            enrollment.setEndedOn(end);
            enrollment.setEndReason(reason);
            enrollmentRepository.saveAndFlush(enrollment);
            LocalDate ended = end;
            lifecycles.forEach(lifecycle -> lifecycle.ended(key(enrollment), ended, paid));
            auditLog.record(entry(ENROLLMENT_ENDED, student.getId()));
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    /** New enrollment, or the ended one of the same year reopened (back after an archive or a move). */
    private Enrollment create(Student student, Target target, LocalDate from) {
        Enrollment enrollment = enrollmentRepository
                .findByStudentIdAndAcademicYearId(student.getId(), target.year().id())
                .orElse(null);
        if (enrollment != null) {
            if (enrollment.getEndedOn() == null) {
                throw ApiProblemException.conflict(ProblemCodes.ENROLLMENT_ALREADY_ENROLLED);
            }
            reopen(enrollment);
            place(enrollment, target, from);
            return enrollment;
        }
        try {
            enrollment = enrollmentRepository.saveAndFlush(Enrollment.builder()
                    .studentId(student.getId())
                    .establishmentId(target.year().establishmentId())
                    .academicYearId(target.year().id())
                    .enrolledOn(from)
                    .build());
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_YEAR)) {
                throw ApiProblemException.conflict(ProblemCodes.ENROLLMENT_ALREADY_ENROLLED);
            }
            throw e;
        }
        place(enrollment, target, from);
        return enrollment;
    }

    /** Rule 4: no overlap. Same place again without a gap: the last placement simply goes on. */
    private void place(Enrollment enrollment, Target target, LocalDate from) {
        EnrollmentPlacement last = latestOrNull(enrollment);
        if (last != null) {
            boolean touches = last.getToDate() == null || !last.getToDate().isBefore(from.minusDays(1));
            if (last.getToDate() != null && touches && samePlace(last, target)) {
                last.setToDate(null);
                placementRepository.saveAndFlush(last);
                return;
            }
            if (from.isBefore(last.getFromDate())) {
                throw new FieldValidationException("fromDate", ProblemCodes.ENROLLMENT_DATE_INVALID);
            }
            if (from.equals(last.getFromDate())) {
                if (backToPrevious(enrollment, last, target)) {
                    return;
                }
                last.setOfferedLevelId(target.level().id());
                last.setSchoolClassId(classId(target));
                last.setToDate(null);
                placementRepository.saveAndFlush(last);
                return;
            }
            if (last.getToDate() == null || !last.getToDate().isBefore(from)) {
                last.setToDate(from.minusDays(1));
                placementRepository.saveAndFlush(last);
            }
        }
        placementRepository.saveAndFlush(EnrollmentPlacement.builder()
                .enrollmentId(enrollment.getId())
                .academicYearId(enrollment.getAcademicYearId())
                .offeredLevelId(target.level().id())
                .schoolClassId(classId(target))
                .fromDate(from)
                .build());
    }

    /** A change undone the same day: the placement before {@code last} goes on, without a second period. */
    private boolean backToPrevious(Enrollment enrollment, EnrollmentPlacement last, Target target) {
        List<EnrollmentPlacement> placements =
                placementRepository.findByEnrollmentIdOrderByFromDateDesc(enrollment.getId());
        if (placements.size() < 2) {
            return false;
        }
        EnrollmentPlacement previous = placements.get(1);
        if (!samePlace(previous, target) || !last.getFromDate().minusDays(1).equals(previous.getToDate())) {
            return false;
        }
        placementRepository.delete(last);
        placementRepository.flush();
        previous.setToDate(null);
        placementRepository.saveAndFlush(previous);
        return true;
    }

    private void reopen(Enrollment enrollment) {
        enrollment.setEndedOn(null);
        enrollment.setEndReason(null);
        enrollmentRepository.saveAndFlush(enrollment);
    }

    private void beforeRemoved(List<Enrollment> enrollments, @Nullable LocalDate leftOn, PaidInstallments paid) {
        List<Key> keys = enrollments.stream().map(EnrollmentService::key).toList();
        lifecycles.forEach(lifecycle -> lifecycle.beforeRemoved(keys, leftOn, paid));
    }

    private void remove(Enrollment enrollment, @Nullable LocalDate leftOn, PaidInstallments paid) {
        beforeRemoved(List.of(enrollment), leftOn, paid);
        if (referenceProbe.isReferenced("enrollment", enrollment.getId(), AGGREGATE_TABLES)) {
            throw ApiProblemException.conflict(ProblemCodes.ENROLLMENT_IN_USE);
        }
        try {
            placementRepository.deleteAll(
                    placementRepository.findByEnrollmentIdOrderByFromDateDesc(enrollment.getId()));
            placementRepository.flush();
            enrollmentRepository.delete(enrollment);
            enrollmentRepository.flush();
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.inUseOr(e, ProblemCodes.ENROLLMENT_IN_USE);
        }
    }

    /** AC-2: active level of the year, active class of that level; both locked until commit. */
    private Target resolve(AcademicYearRef year, @Nullable UUID levelId, @Nullable UUID schoolClassId, String prefix) {
        OfferedLevelRef level = levelId == null
                ? null
                : academic.lockOfferedLevel(levelId)
                        .filter(l -> l.active() && l.academicYearId().equals(year.id()))
                        .orElse(null);
        if (level == null) {
            throw new FieldValidationException(prefix + "offeredLevelId", ProblemCodes.ENROLLMENT_LEVEL_INVALID);
        }
        if (schoolClassId == null) {
            return new Target(year, level, null);
        }
        ClassRef schoolClass = academic.lockClass(schoolClassId)
                .filter(c -> c.active() && c.offeredLevelId().equals(level.id()))
                .orElseThrow(() ->
                        new FieldValidationException(prefix + "schoolClassId", ProblemCodes.ENROLLMENT_CLASS_INVALID));
        return new Target(year, level, schoolClass);
    }

    /** AC-4, AC-8: inside the year and not in the future; a year not started takes its first day only. */
    private LocalDate fromDate(AcademicYearRef year, @Nullable LocalDate requested) {
        LocalDate latest = max(rules.today(), year.startDate());
        LocalDate from = requested == null ? latest : requested;
        if (from.isBefore(year.startDate()) || from.isAfter(latest) || from.isAfter(year.endDate())) {
            throw new FieldValidationException("fromDate", ProblemCodes.ENROLLMENT_DATE_INVALID);
        }
        return from;
    }

    /** AC-6: a warning, not a limit; exact because the class row is locked. */
    private void checkCapacity(@Nullable ClassRef schoolClass, int added, boolean confirmed) {
        if (schoolClass == null || schoolClass.capacity() == null || confirmed) {
            return;
        }
        long after = placementRepository.countActiveInClass(schoolClass.id()) + added;
        if (after > schoolClass.capacity()) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT,
                    ProblemCodes.CLASS_OVER_CAPACITY,
                    "Class over capacity",
                    List.of(),
                    Map.of("capacity", schoolClass.capacity(), "studentsAfter", after));
        }
    }

    private void requireOpen(AcademicYearRef year) {
        if (year.endDate().isBefore(rules.today())) {
            throw ApiProblemException.conflict(ProblemCodes.ACADEMIC_YEAR_CLOSED);
        }
    }

    /** Re-reads the student under its lock: still active, still in the establishment that was checked. */
    private void lockActive(Student student, UUID establishmentId) {
        entityManager.refresh(student, LockModeType.PESSIMISTIC_WRITE);
        if (student.getStatus() != StudentStatus.ACTIVE) {
            throw ApiProblemException.conflict(ProblemCodes.STUDENT_INVALID_STATUS);
        }
        if (!student.getEstablishmentId().equals(establishmentId)) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
    }

    /** ADR-0014 §1b (g): a write also needs the write role where the enrollment took place. */
    private Enrollment load(Student student, UUID enrollmentId) {
        Enrollment enrollment = enrollmentRepository
                .findByIdAndStudentId(enrollmentId, student.getId())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.ENROLLMENT_NOT_FOUND));
        if (!access.can(enrollment.getEstablishmentId(), StudentRoles.WRITE)) {
            throw StudentAccess.forbidden();
        }
        return enrollment;
    }

    private boolean candidate(@Nullable Enrollment enrollment, Target target) {
        if (enrollment == null || enrollment.getEndedOn() != null) {
            return true;
        }
        EnrollmentPlacement current = latest(enrollment);
        return current.getSchoolClassId() == null
                && current.getOfferedLevelId().equals(target.level().id());
    }

    private EnrollmentPlacement latest(Enrollment enrollment) {
        return Objects.requireNonNull(latestOrNull(enrollment), "An enrollment has at least one placement");
    }

    private @Nullable EnrollmentPlacement latestOrNull(Enrollment enrollment) {
        List<EnrollmentPlacement> placements =
                placementRepository.findByEnrollmentIdOrderByFromDateDesc(enrollment.getId());
        return placements.isEmpty() ? null : placements.getFirst();
    }

    private static boolean samePlace(EnrollmentPlacement placement, Target target) {
        return placement.getOfferedLevelId().equals(target.level().id())
                && Objects.equals(placement.getSchoolClassId(), classId(target));
    }

    private static @Nullable UUID classId(Target target) {
        return target.schoolClass() == null ? null : target.schoolClass().id();
    }

    private static LocalDate max(LocalDate a, LocalDate b) {
        return a.isAfter(b) ? a : b;
    }

    private <T> T write(String action, UUID studentId, java.util.function.Supplier<T> body) {
        return auditLog.guard(entry(action, studentId), () -> transactions.inTransaction(body));
    }

    private AuditEntry entry(String action, @Nullable UUID studentId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_STUDENT, studentId)
                .build();
    }
}
