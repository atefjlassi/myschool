package com.myschool.academic.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.AcademicYearRepository;
import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.OfferedLevelRepository;
import com.myschool.academic.internal.domain.SchoolClass;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** {@link AcademicStructureApi} over the current tenant (F-101 design 1). */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class AcademicStructureService implements AcademicStructureApi {

    private final AcademicYearRepository academicYearRepository;
    private final OfferedLevelRepository offeredLevelRepository;
    private final SchoolClassRepository schoolClassRepository;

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
