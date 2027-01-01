package com.myschool.academic.internal.service;

import com.myschool.academic.LevelSubjectUse;
import com.myschool.academic.LevelSubjectWithdrawn;
import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.LevelSubject;
import com.myschool.academic.internal.domain.LevelSubjectRepository;
import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.OfferedLevelRepository;
import com.myschool.academic.internal.domain.SchoolClass;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import com.myschool.academic.internal.domain.Subject;
import com.myschool.academic.internal.domain.SubjectRepository;
import com.myschool.academic.internal.service.UsualSubjects.Line;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.ReferenceProbe;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.text.TextFolding;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/**
 * Subjects and coefficients of the levels of a school year (F-201 AC-1 to AC-12, ADR-0031). A level is saved as a whole,
 * under the version of the offered level, which every save raises. The controller has checked the role of the caller in
 * the establishment.
 *
 * <p>Lock order: levels by id. The subjects of a teacher are given under a shared lock of the level, so a subject cannot
 * be taken out while it is being given.
 */
@Service
@RequiredArgsConstructor
public class LevelSubjectService {

    private static final String TABLE = "level_subject";

    private final LevelSubjectRepository repository;
    private final SubjectRepository subjectRepository;
    private final OfferedLevelRepository offeredLevelRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final YearLookup yearLookup;
    private final UsualSubjects usualSubjects;
    private final List<LevelSubjectUse> uses;
    private final ReferenceProbe referenceProbe;
    private final ApplicationEventPublisher publisher;
    private final EntityManager entityManager;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final Clock clock;

    /** One subject of the list that is saved, in the order of the report card. */
    public record Item(
            @Nullable UUID subjectId,
            boolean counted,
            @Nullable BigDecimal coefficient) {}

    /** State of the subjects of a level (AC-1). */
    public enum State {
        EMPTY,
        INCOMPLETE,
        COMPLETE
    }

    /** Counts of a level for "Matières". */
    public record Summary(OfferedLevel level, String cycle, State state, int subjects, int missing, BigDecimal total) {}

    public record Overview(AcademicYear year, boolean open, List<Summary> levels) {}

    /** A usual subject of an empty level. */
    public record UsualLine(
            String nameFr, String nameAr, @Nullable BigDecimal coefficient) {}

    /** {@code checked}: every coefficient is filled in. */
    public record Usual(OfferedLevel level, boolean checked, BigDecimal total, List<UsualLine> lines) {}

    public record View(LevelSubject line, Subject subject, int teachers) {}

    public record Level(
            OfferedLevel level,
            AcademicYear year,
            boolean open,
            List<String> classNames,
            Summary summary,
            List<View> subjects) {}

    public Overview overview(UUID establishmentId, UUID academicYearId) {
        return transactions.readOnly(() -> overview(yearLookup.requireYear(establishmentId, academicYearId)));
    }

    /** What {@link #fill} would copy into the levels that have no subject. */
    public List<Usual> usual(UUID establishmentId, UUID academicYearId) {
        return transactions.readOnly(() -> {
            yearLookup.requireYear(establishmentId, academicYearId);
            Set<UUID> filled = repository.findByAcademicYearIdAndActiveTrue(academicYearId).stream()
                    .map(LevelSubject::getOfferedLevelId)
                    .collect(Collectors.toSet());
            return levels(academicYearId).stream()
                    .filter(level -> !filled.contains(level.getId()))
                    .map(level -> usual(level, usualSubjects.of(level)))
                    .filter(usual -> !usual.lines().isEmpty())
                    .toList();
        });
    }

    /** AC-2: all or none; a level that has subjects is never changed. */
    public Overview fill(UUID establishmentId, UUID academicYearId, List<UUID> offeredLevelIds) {
        UUID tenantId = tenantContext.requireTenant();
        return auditLog.guard(
                SubjectAuditActions.level(SubjectAuditActions.FILLED, tenantId, null),
                () -> transactions.inTransaction(() -> {
                    AcademicYear year = requireOpen(establishmentId, academicYearId);
                    Map<UUID, OfferedLevel> locked = new HashMap<>();
                    offeredLevelIds.stream().distinct().sorted().forEach(id -> locked.put(id, lock(year, id)));
                    List<FieldError> filled = new ArrayList<>();
                    for (int i = 0; i < offeredLevelIds.size(); i++) {
                        if (rows(offeredLevelIds.get(i)).stream().anyMatch(LevelSubject::getActive)) {
                            filled.add(new FieldError("offeredLevelIds[" + i + "]", ProblemCodes.LEVEL_HAS_SUBJECTS));
                        }
                    }
                    if (!filled.isEmpty()) {
                        throw ApiProblemException.conflict(ProblemCodes.LEVEL_HAS_SUBJECTS, filled);
                    }
                    SchoolSubjects school = new SchoolSubjects(establishmentId);
                    // reading the lines of the next level already writes those of the one before
                    orConflict(() -> {
                        locked.values().stream()
                                .sorted(Comparator.comparing(OfferedLevel::getSortOrder))
                                .forEach(level -> {
                                    copy(level, school);
                                    raiseVersion(level);
                                    auditLog.record(SubjectAuditActions.level(
                                            SubjectAuditActions.FILLED, tenantId, level.getId()));
                                });
                        repository.flush();
                    });
                    return overview(year);
                }));
    }

    public Level level(UUID establishmentId, UUID academicYearId, UUID offeredLevelId) {
        return transactions.readOnly(() -> {
            AcademicYear year = yearLookup.requireYear(establishmentId, academicYearId);
            OfferedLevel level = offeredLevelRepository
                    .findByIdAndAcademicYearId(offeredLevelId, academicYearId)
                    .filter(this::usable)
                    .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.OFFERED_LEVEL_NOT_FOUND));
            return view(level, year);
        });
    }

    /**
     * AC-4, AC-7 to AC-12: the whole list, in order. A subject left out is deleted when nothing ever used it, otherwise
     * hidden; when a teacher has it today, {@code confirmedWithdrawals} must name it.
     */
    public Level save(
            UUID establishmentId,
            UUID academicYearId,
            UUID offeredLevelId,
            Long version,
            List<Item> items,
            Collection<UUID> confirmedWithdrawals) {
        UUID tenantId = tenantContext.requireTenant();
        return auditLog.guard(
                SubjectAuditActions.level(SubjectAuditActions.SAVED, tenantId, offeredLevelId),
                () -> transactions.inTransaction(() -> {
                    AcademicYear year = requireOpen(establishmentId, academicYearId);
                    OfferedLevel level = lock(year, offeredLevelId);
                    AcademicYearService.checkVersion(level.getVersion(), version);
                    validate(establishmentId, items);
                    Map<UUID, LevelSubject> existing = rows(offeredLevelId).stream()
                            .collect(Collectors.toMap(LevelSubject::getSubjectId, Function.identity()));
                    List<UUID> before = activeSubjects(existing.values());
                    takeOut(level, existing, items, new HashSet<>(confirmedWithdrawals));
                    for (int i = 0; i < items.size(); i++) {
                        put(level, existing.get(items.get(i).subjectId()), items.get(i), i + 1);
                    }
                    List<UUID> after = items.stream().map(Item::subjectId).toList();
                    if (!keptIn(before, after).equals(keptIn(after, before))) {
                        auditLog.record(
                                SubjectAuditActions.level(SubjectAuditActions.REORDERED, tenantId, offeredLevelId));
                    }
                    raiseVersion(level);
                    orConflict(repository::flush);
                    return view(level, year);
                }));
    }

    // ---------------------------------------------------------------------------------- save

    private void validate(UUID establishmentId, List<Item> items) {
        Set<UUID> known = subjectRepository.findByEstablishmentId(establishmentId).stream()
                .map(Subject::getId)
                .collect(Collectors.toSet());
        Set<UUID> seen = new HashSet<>();
        List<FieldError> errors = new ArrayList<>();
        for (int i = 0; i < items.size(); i++) {
            Item item = items.get(i);
            String path = "subjects[" + i + "]";
            if (!known.contains(item.subjectId())) {
                errors.add(new FieldError(path + ".subjectId", ProblemCodes.SUBJECT_UNKNOWN));
            } else if (!seen.add(item.subjectId())) {
                errors.add(new FieldError(path + ".subjectId", ProblemCodes.SUBJECT_REPEATED));
            }
            String code = Coefficients.error(item.counted(), item.coefficient());
            if (code != null) {
                errors.add(new FieldError(path + ".coefficient", code));
            }
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    private void takeOut(OfferedLevel level, Map<UUID, LevelSubject> existing, List<Item> items, Set<UUID> confirmed) {
        Set<UUID> wanted = items.stream().map(Item::subjectId).collect(Collectors.toSet());
        List<LevelSubject> removed = existing.values().stream()
                .filter(row -> row.getActive() && !wanted.contains(row.getSubjectId()))
                .sorted(Comparator.comparing(LevelSubject::getSortOrder))
                .toList();
        if (removed.isEmpty()) {
            return;
        }
        List<UUID> ids = removed.stream().map(LevelSubject::getId).toList();
        Map<UUID, Integer> teachers = teachersToday(ids);
        List<FieldError> toConfirm = ids.stream()
                .filter(id -> teachers.getOrDefault(id, 0) > 0 && !confirmed.contains(id))
                .map(id -> new FieldError("subjects[" + id + "]", ProblemCodes.SUBJECT_IN_USE))
                .toList();
        if (!toConfirm.isEmpty()) {
            throw ApiProblemException.conflict(ProblemCodes.SUBJECT_IN_USE, toConfirm);
        }
        Set<UUID> used = referenceProbe.referenced(TABLE, ids, Set.of());
        for (LevelSubject row : removed) {
            record(
                    SubjectAuditActions.REMOVED,
                    level,
                    row.getSubjectId(),
                    "coefficient " + SubjectAuditActions.weight(row.getCounted(), row.getCoefficient()));
            if (used.contains(row.getId())) {
                row.setActive(false);
                repository.save(row);
                publisher.publishEvent(new LevelSubjectWithdrawn(row.getId()));
            } else {
                repository.delete(row);
            }
        }
    }

    private void put(OfferedLevel level, @Nullable LevelSubject row, Item item, int place) {
        String weight = SubjectAuditActions.weight(item.counted(), item.coefficient());
        if (row == null) {
            repository.save(line(level, item.subjectId(), item.counted(), item.coefficient(), place));
            record(SubjectAuditActions.ADDED, level, item.subjectId(), "coefficient " + weight);
            return;
        }
        if (!row.getActive()) {
            record(SubjectAuditActions.ADDED, level, item.subjectId(), "coefficient " + weight);
        } else if (row.getCounted() != item.counted() || !Coefficients.same(row.getCoefficient(), item.coefficient())) {
            String old = SubjectAuditActions.weight(row.getCounted(), row.getCoefficient());
            record(SubjectAuditActions.CHANGED, level, item.subjectId(), "coefficient " + old + " -> " + weight);
        }
        row.setActive(true);
        row.setCounted(item.counted());
        if (!Coefficients.same(row.getCoefficient(), item.coefficient())) {
            row.setCoefficient(item.coefficient());
        }
        row.setSortOrder(place);
        repository.save(row);
    }

    private void record(String action, OfferedLevel level, UUID subjectId, String reason) {
        auditLog.record(
                SubjectAuditActions.inLevel(action, tenantContext.requireTenant(), level.getId(), subjectId, reason));
    }

    /** {@code list} without what {@code other} does not have: the order is compared on what both have. */
    private static List<UUID> keptIn(List<UUID> list, List<UUID> other) {
        return list.stream().filter(Set.copyOf(other)::contains).toList();
    }

    private static List<UUID> activeSubjects(Collection<LevelSubject> rows) {
        return rows.stream()
                .filter(LevelSubject::getActive)
                .sorted(Comparator.comparing(LevelSubject::getSortOrder))
                .map(LevelSubject::getSubjectId)
                .toList();
    }

    // ---------------------------------------------------------------------------------- fill

    /** The subjects of the school while levels are filled: a name it already has is used again. */
    private final class SchoolSubjects {

        private final UUID establishmentId;
        private final Map<UUID, Subject> byCatalog = new HashMap<>();
        private final Map<String, Subject> byFrench = new HashMap<>();
        private final Map<String, Subject> byArabic = new HashMap<>();

        SchoolSubjects(UUID establishmentId) {
            this.establishmentId = establishmentId;
            subjectRepository.findByEstablishmentId(establishmentId).forEach(this::remember);
        }

        Subject forLine(Line line) {
            Subject known = byCatalog.get(line.subject().getId());
            if (known == null) {
                known = byFrench.get(TextFolding.fold(line.subject().getLabelFr()));
            }
            if (known == null) {
                known = byArabic.get(TextFolding.fold(line.subject().getLabelAr()));
            }
            return known != null ? known : create(line);
        }

        private Subject create(Line line) {
            Subject subject = subjectRepository.save(Subject.builder()
                    .establishmentId(establishmentId)
                    .catalogSubjectId(line.subject().getId())
                    .nameFr(line.subject().getLabelFr())
                    .nameAr(line.subject().getLabelAr())
                    .nameFrKey(TextFolding.fold(line.subject().getLabelFr()))
                    .nameArKey(TextFolding.fold(line.subject().getLabelAr()))
                    .build());
            remember(subject);
            return subject;
        }

        private void remember(Subject subject) {
            if (subject.getCatalogSubjectId() != null) {
                byCatalog.put(subject.getCatalogSubjectId(), subject);
            }
            byFrench.put(subject.getNameFrKey(), subject);
            byArabic.put(subject.getNameArKey(), subject);
        }
    }

    private void copy(OfferedLevel level, SchoolSubjects school) {
        // subjects hidden earlier (AC-11) keep their row
        Map<UUID, LevelSubject> hidden =
                rows(level.getId()).stream().collect(Collectors.toMap(LevelSubject::getSubjectId, Function.identity()));
        Set<UUID> placed = new HashSet<>();
        int place = 0;
        for (Line line : usualSubjects.of(level)) {
            UUID subjectId = school.forLine(line).getId();
            if (!placed.add(subjectId)) {
                continue; // the school uses one name for two usual subjects
            }
            place++;
            LevelSubject row = hidden.get(subjectId);
            if (row == null) {
                row = line(level, subjectId, true, line.coefficient(), place);
            } else {
                row.setActive(true);
                row.setCounted(true);
                row.setCoefficient(line.coefficient());
                row.setSortOrder(place);
            }
            repository.save(row);
        }
    }

    private static LevelSubject line(
            OfferedLevel level, UUID subjectId, boolean counted, @Nullable BigDecimal coefficient, int place) {
        return LevelSubject.builder()
                .establishmentId(level.getEstablishmentId())
                .academicYearId(level.getAcademicYearId())
                .offeredLevelId(level.getId())
                .subjectId(subjectId)
                .counted(counted)
                .coefficient(coefficient)
                .sortOrder(place)
                .active(true)
                .build();
    }

    private static Usual usual(OfferedLevel level, List<Line> lines) {
        return new Usual(
                level,
                lines.stream().allMatch(line -> line.coefficient() != null),
                Coefficients.total(lines.stream().map(Line::coefficient).toList()),
                lines.stream()
                        .map(line -> new UsualLine(
                                line.subject().getLabelFr(), line.subject().getLabelAr(), line.coefficient()))
                        .toList());
    }

    // ---------------------------------------------------------------------------------- read

    private Overview overview(AcademicYear year) {
        Map<UUID, List<LevelSubject>> byLevel = repository.findByAcademicYearIdAndActiveTrue(year.getId()).stream()
                .collect(Collectors.groupingBy(LevelSubject::getOfferedLevelId));
        return new Overview(
                year,
                isOpen(year),
                levels(year.getId()).stream()
                        .map(level -> summary(level, byLevel.getOrDefault(level.getId(), List.of())))
                        .toList());
    }

    private Level view(OfferedLevel level, AcademicYear year) {
        List<LevelSubject> rows =
                rows(level.getId()).stream().filter(LevelSubject::getActive).toList();
        Map<UUID, Subject> subjects =
                subjectRepository
                        .findAllById(
                                rows.stream().map(LevelSubject::getSubjectId).toList())
                        .stream()
                        .collect(Collectors.toMap(Subject::getId, Function.identity()));
        Map<UUID, Integer> teachers =
                teachersToday(rows.stream().map(LevelSubject::getId).toList());
        List<String> classNames = schoolClassRepository.findByOfferedLevelId(level.getId()).stream()
                .filter(schoolClass -> Boolean.TRUE.equals(schoolClass.getActive()))
                .map(SchoolClass::getName)
                .sorted(Comparator.comparing((String name) -> name.toLowerCase(Locale.ROOT)))
                .toList();
        return new Level(
                level,
                year,
                isOpen(year),
                classNames,
                summary(level, rows),
                rows.stream()
                        .map(row ->
                                new View(row, subjects.get(row.getSubjectId()), teachers.getOrDefault(row.getId(), 0)))
                        .toList());
    }

    private Summary summary(OfferedLevel level, List<LevelSubject> rows) {
        int missing = (int) rows.stream()
                .filter(row -> row.getCounted() && row.getCoefficient() == null)
                .count();
        State state = rows.isEmpty() ? State.EMPTY : missing > 0 ? State.INCOMPLETE : State.COMPLETE;
        return new Summary(
                level,
                usualSubjects.cycleOf(level),
                state,
                rows.size(),
                missing,
                Coefficients.total(
                        rows.stream().map(LevelSubject::getCoefficient).toList()));
    }

    /** Active levels that can have subjects, in catalog order. */
    private List<OfferedLevel> levels(UUID academicYearId) {
        return offeredLevelRepository.findByAcademicYearIdOrderBySortOrderAscIdAsc(academicYearId).stream()
                .filter(this::usable)
                .toList();
    }

    private boolean usable(OfferedLevel level) {
        return Boolean.TRUE.equals(level.getActive()) && usualSubjects.hasSubjects(level);
    }

    private List<LevelSubject> rows(UUID offeredLevelId) {
        return repository.findByOfferedLevelIdOrderBySortOrderAscIdAsc(offeredLevelId);
    }

    private Map<UUID, Integer> teachersToday(Collection<UUID> ids) {
        Map<UUID, Integer> counts = new HashMap<>();
        if (!ids.isEmpty()) {
            uses.forEach(use -> use.teachersToday(ids).forEach((id, n) -> counts.merge(id, n, Integer::sum)));
        }
        return counts;
    }

    // ---------------------------------------------------------------------------------- locks

    private AcademicYear requireOpen(UUID establishmentId, UUID academicYearId) {
        AcademicYear year = yearLookup.requireYear(establishmentId, academicYearId);
        if (!isOpen(year)) {
            throw ApiProblemException.conflict(ProblemCodes.ACADEMIC_YEAR_CLOSED);
        }
        return year;
    }

    private boolean isOpen(AcademicYear year) {
        return !year.getEndDate().isBefore(LocalDate.now(clock.withZone(AcademicSetupRequirements.SCHOOL_ZONE)));
    }

    /** Locks the level until the end of the transaction, then reads it again. */
    private OfferedLevel lock(AcademicYear year, UUID offeredLevelId) {
        OfferedLevel level = offeredLevelRepository
                .findByIdAndAcademicYearId(offeredLevelId, year.getId())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.OFFERED_LEVEL_NOT_FOUND));
        entityManager.refresh(level, LockModeType.PESSIMISTIC_WRITE);
        if (!usable(level)) {
            throw ApiProblemException.notFound(ProblemCodes.OFFERED_LEVEL_NOT_FOUND);
        }
        return level;
    }

    /** The list of a level has no version of its own: it is the one of the level (ADR-0031 §3). */
    private void raiseVersion(OfferedLevel level) {
        entityManager.lock(level, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
    }

    private static void orConflict(Runnable writes) {
        try {
            writes.run();
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e)) {
                // the same subject was created at the same moment by someone else
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
            throw e;
        }
    }
}
