package com.myschool.academic.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.LevelSubjectRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.academic.TermRef;
import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.AcademicYearRepository;
import com.myschool.academic.internal.domain.LevelSubject;
import com.myschool.academic.internal.domain.LevelSubjectRepository;
import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.OfferedLevelRepository;
import com.myschool.academic.internal.domain.SchoolClass;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import com.myschool.academic.internal.domain.Subject;
import com.myschool.academic.internal.domain.SubjectRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** {@link AcademicStructureApi} over the current tenant (F-101 design 1). */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class AcademicStructureService implements AcademicStructureApi {

    private final AcademicYearRepository academicYearRepository;
    private final OfferedLevelRepository offeredLevelRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final LevelSubjectRepository levelSubjectRepository;
    private final SubjectRepository subjectRepository;
    private final EntityManager entityManager;

    @Override
    public Optional<AcademicYearRef> currentYear(UUID establishmentId, LocalDate date) {
        return currentYearEntity(
                        academicYearRepository.findByEstablishmentIdOrderByStartDateDesc(establishmentId), date)
                .map(AcademicStructureService::ref);
    }

    @Override
    public List<OfferedLevelRef> offeredLevels(UUID academicYearId) {
        return offeredLevelRepository.findByAcademicYearIdOrderBySortOrderAscIdAsc(academicYearId).stream()
                .map(AcademicStructureService::ref)
                .toList();
    }

    @Override
    public List<ClassRef> classes(UUID academicYearId) {
        return schoolClassRepository.findByAcademicYearId(academicYearId).stream()
                .map(AcademicStructureService::ref)
                .toList();
    }

    @Override
    public Optional<ClassRef> findClass(UUID classId) {
        return schoolClassRepository.findById(classId).map(AcademicStructureService::ref);
    }

    @Override
    public Optional<AcademicYearRef> findYear(UUID academicYearId) {
        return academicYearRepository.findById(academicYearId).map(AcademicStructureService::ref);
    }

    @Override
    public List<TermRef> terms(UUID academicYearId) {
        return academicYearRepository.findById(academicYearId).stream()
                .flatMap(year -> year.getTerms().stream())
                .map(term -> new TermRef(term.getOrdinal(), term.getStartDate(), term.getEndDate()))
                .toList();
    }

    @Override
    public List<AcademicYearRef> years(UUID establishmentId) {
        return academicYearRepository.findByEstablishmentIdOrderByStartDateDesc(establishmentId).stream()
                .map(AcademicStructureService::ref)
                .toList();
    }

    @Override
    public List<OfferedLevelRef> findOfferedLevels(Collection<UUID> offeredLevelIds) {
        return offeredLevelRepository.findAllById(offeredLevelIds).stream()
                .map(AcademicStructureService::ref)
                .toList();
    }

    @Override
    public List<ClassRef> findClasses(Collection<UUID> classIds) {
        return schoolClassRepository.findAllById(classIds).stream()
                .map(AcademicStructureService::ref)
                .toList();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<OfferedLevelRef> lockOfferedLevel(UUID offeredLevelId) {
        return locked(OfferedLevel.class, offeredLevelId, LockModeType.PESSIMISTIC_READ)
                .map(AcademicStructureService::ref);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<ClassRef> lockClass(UUID classId) {
        return locked(SchoolClass.class, classId, LockModeType.PESSIMISTIC_WRITE)
                .map(AcademicStructureService::ref);
    }

    @Override
    public List<LevelSubjectRef> levelSubjects(Collection<UUID> offeredLevelIds) {
        List<LevelSubject> rows =
                levelSubjectRepository.findByOfferedLevelIdInAndActiveTrueOrderBySortOrderAscIdAsc(offeredLevelIds);
        Map<UUID, Subject> subjects =
                subjectRepository
                        .findAllById(
                                rows.stream().map(LevelSubject::getSubjectId).collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Subject::getId, Function.identity()));
        return rows.stream()
                .map(row -> {
                    Subject subject = subjects.get(row.getSubjectId());
                    return new LevelSubjectRef(
                            row.getId(),
                            row.getOfferedLevelId(),
                            subject.getNameFr(),
                            subject.getNameAr(),
                            row.getCounted(),
                            row.getCoefficient());
                })
                .toList();
    }

    /** Locks, then re-reads: the row may already be in the persistence context with an older state. */
    private <T> Optional<T> locked(Class<T> type, UUID id, LockModeType mode) {
        T entity = entityManager.find(type, id);
        if (entity != null) {
            entityManager.refresh(entity, mode);
        }
        return Optional.ofNullable(entity);
    }

    /**
     * The one rule for the current year (F-101 AC-13): the year containing {@code date}; otherwise the next
     * one to start (summer break: the year being prepared); otherwise the most recent. Years of an
     * establishment never overlap.
     */
    static Optional<AcademicYear> currentYearEntity(List<AcademicYear> years, LocalDate date) {
        return years.stream()
                .filter(y -> !y.getEndDate().isBefore(date))
                .min(Comparator.comparing(AcademicYear::getStartDate))
                .or(() -> years.stream().max(Comparator.comparing(AcademicYear::getStartDate)));
    }

    static AcademicYearRef ref(AcademicYear y) {
        return new AcademicYearRef(y.getId(), y.getEstablishmentId(), y.getLabel(), y.getStartDate(), y.getEndDate());
    }

    static OfferedLevelRef ref(OfferedLevel l) {
        return new OfferedLevelRef(
                l.getId(),
                l.getEstablishmentId(),
                l.getAcademicYearId(),
                l.getCatalogLevelId(),
                l.getCatalogSectionId(),
                l.getLabelFr(),
                l.getLabelAr(),
                l.getShortCode(),
                Boolean.TRUE.equals(l.getActive()));
    }

    static ClassRef ref(SchoolClass c) {
        return new ClassRef(
                c.getId(),
                c.getEstablishmentId(),
                c.getAcademicYearId(),
                c.getOfferedLevelId(),
                c.getName(),
                c.getCapacity() == null ? null : c.getCapacity().intValue(),
                Boolean.TRUE.equals(c.getActive()));
    }
}
