package com.myschool.academic.internal.web;

import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.SchoolClass;
import com.myschool.academic.internal.domain.Term;
import com.myschool.academic.internal.service.AcademicOverviewService;
import com.myschool.academic.internal.service.AcademicYearCommand;
import com.myschool.academic.internal.service.CatalogService;
import com.myschool.api.model.AcademicOverview;
import com.myschool.api.model.AcademicYearList;
import com.myschool.api.model.AcademicYearRequest;
import com.myschool.api.model.Catalog;
import com.myschool.api.model.CatalogCycle;
import com.myschool.api.model.CatalogLevel;
import com.myschool.api.model.CatalogSchoolTerm;
import com.myschool.api.model.CatalogSchoolYear;
import com.myschool.api.model.CatalogSection;
import com.myschool.api.model.CatalogSectionMode;
import com.myschool.api.model.Cycle;
import com.myschool.api.model.EstablishmentAcademicOverview;
import com.myschool.api.model.OfferedLevelList;
import com.myschool.api.model.SchoolClassList;
import java.util.Comparator;
import java.util.List;

/** Generated OpenAPI DTOs to/from academic types (F-101). */
final class AcademicWebMapper {

    private AcademicWebMapper() {}

    static Catalog toCatalog(CatalogService.Snapshot snapshot) {
        return new Catalog()
                .catalogVersion((int) snapshot.version())
                .cycles(snapshot.cycles().stream()
                        .map(cycle -> new CatalogCycle()
                                .id(cycle.cycle().getId())
                                .code(Cycle.fromValue(cycle.cycle().getCode()))
                                .labelFr(cycle.cycle().getLabelFr())
                                .labelAr(cycle.cycle().getLabelAr())
                                .levels(cycle.levels().stream()
                                        .map(AcademicWebMapper::toLevel)
                                        .toList()))
                        .toList())
                .schoolYears(snapshot.schoolYears().stream()
                        .map(view -> new CatalogSchoolYear()
                                .label(view.year().getLabel())
                                .startDate(view.year().getStartDate())
                                .endDate(view.year().getEndDate())
                                .terms(view.terms().stream()
                                        .map(term -> new CatalogSchoolTerm()
                                                .ordinal(term.getOrdinal().intValue())
                                                .startDate(term.getStartDate())
                                                .endDate(term.getEndDate()))
                                        .toList()))
                        .toList());
    }

    static AcademicOverview toOverview(AcademicOverviewService.Overview overview) {
        return new AcademicOverview()
                .academicYearLabel(overview.yearLabel())
                .activeClassCount(overview.activeClassCount())
                .establishments(overview.establishments().stream()
                        .map(establishment -> new EstablishmentAcademicOverview()
                                .establishmentId(establishment.establishmentId())
                                .academicYearLabel(establishment.yearLabel())
                                .offeredLevelCount(establishment.offeredLevelCount())
                                .activeClassCount(establishment.activeClassCount()))
                        .toList());
    }

    private static CatalogLevel toLevel(CatalogService.LevelView view) {
        return new CatalogLevel()
                .id(view.level().getId())
                .code(view.level().getCode())
                .labelFr(view.level().getLabelFr())
                .labelAr(view.level().getLabelAr())
                .shortCode(view.level().getShortCode())
                .sectionMode(CatalogSectionMode.fromValue(
                        view.level().getSectionMode().name()))
                .sections(view.sections().stream()
                        .map(s -> new CatalogSection()
                                .id(s.section().getId())
                                .code(s.section().getCode())
                                .labelFr(s.section().getLabelFr())
                                .labelAr(s.section().getLabelAr())
                                .shortCode(s.section().getShortCode()))
                        .toList());
    }

    static AcademicYearCommand toCommand(AcademicYearRequest request) {
        return AcademicYearCommand.builder()
                .label(request.getLabel())
                .startDate(request.getStartDate())
                .endDate(request.getEndDate())
                .terms(
                        request.getTerms() == null
                                ? List.of()
                                : request.getTerms().stream()
                                        .map(t -> t == null
                                                ? null
                                                : AcademicYearCommand.TermCommand.builder()
                                                        .ordinal(t.getOrdinal())
                                                        .startDate(t.getStartDate())
                                                        .endDate(t.getEndDate())
                                                        .build())
                                        .toList())
                .version(request.getVersion())
                .build();
    }

    static com.myschool.api.model.AcademicYear toDto(AcademicYear year) {
        return new com.myschool.api.model.AcademicYear()
                .id(year.getId())
                .establishmentId(year.getEstablishmentId())
                .label(year.getLabel())
                .startDate(year.getStartDate())
                .endDate(year.getEndDate())
                .terms(year.getTerms().stream()
                        .sorted(Comparator.comparing(Term::getOrdinal))
                        .map(t -> new com.myschool.api.model.Term()
                                .id(t.getId())
                                .ordinal(t.getOrdinal().intValue())
                                .startDate(t.getStartDate())
                                .endDate(t.getEndDate()))
                        .toList())
                .version(year.getVersion());
    }

    static AcademicYearList toYearList(List<AcademicYear> years) {
        return new AcademicYearList()
                .content(years.stream().map(AcademicWebMapper::toDto).toList());
    }

    static com.myschool.api.model.OfferedLevel toDto(OfferedLevel level) {
        return new com.myschool.api.model.OfferedLevel()
                .id(level.getId())
                .academicYearId(level.getAcademicYearId())
                .catalogLevelId(level.getCatalogLevelId())
                .catalogSectionId(level.getCatalogSectionId())
                .catalogVersion(level.getCatalogVersion().intValue())
                .labelFr(level.getLabelFr())
                .labelAr(level.getLabelAr())
                .shortCode(level.getShortCode())
                .sortOrder(level.getSortOrder())
                .active(level.getActive())
                .version(level.getVersion());
    }

    static OfferedLevelList toLevelList(List<OfferedLevel> levels) {
        return new OfferedLevelList()
                .content(levels.stream().map(AcademicWebMapper::toDto).toList());
    }

    static com.myschool.api.model.SchoolClass toDto(SchoolClass schoolClass) {
        return new com.myschool.api.model.SchoolClass()
                .id(schoolClass.getId())
                .academicYearId(schoolClass.getAcademicYearId())
                .offeredLevelId(schoolClass.getOfferedLevelId())
                .name(schoolClass.getName())
                .capacity(
                        schoolClass.getCapacity() == null
                                ? null
                                : schoolClass.getCapacity().intValue())
                .active(schoolClass.getActive())
                .version(schoolClass.getVersion());
    }

    static SchoolClassList toClassList(List<SchoolClass> classes) {
        return new SchoolClassList()
                .content(classes.stream().map(AcademicWebMapper::toDto).toList());
    }
}
