package com.myschool.academic.internal.web;

import com.myschool.academic.internal.domain.OfferedLevel;
import com.myschool.academic.internal.domain.Subject;
import com.myschool.academic.internal.service.Coefficients;
import com.myschool.academic.internal.service.LevelSubjectService;
import com.myschool.api.model.EnrollmentLevel;
import com.myschool.api.model.LevelSubject;
import com.myschool.api.model.LevelSubjectOverview;
import com.myschool.api.model.LevelSubjectState;
import com.myschool.api.model.LevelSubjectSummary;
import com.myschool.api.model.LevelSubjects;
import com.myschool.api.model.SubjectNames;
import com.myschool.api.model.UsualSubjectLine;
import com.myschool.api.model.UsualSubjects;
import java.math.BigDecimal;
import org.jspecify.annotations.Nullable;

/** Answers of F-201. */
final class SubjectWebMapper {

    private SubjectWebMapper() {}

    static com.myschool.api.model.Subject toDto(Subject subject) {
        return new com.myschool.api.model.Subject()
                .id(subject.getId())
                .nameFr(subject.getNameFr())
                .nameAr(subject.getNameAr())
                .version(subject.getVersion());
    }

    static LevelSubjectOverview toDto(LevelSubjectService.Overview overview) {
        return new LevelSubjectOverview()
                .academicYearLabel(overview.year().getLabel())
                .open(overview.open())
                .levels(overview.levels().stream().map(SubjectWebMapper::toDto).toList());
    }

    private static LevelSubjectSummary toDto(LevelSubjectService.Summary summary) {
        return new LevelSubjectSummary()
                .level(level(summary.level()))
                .cycle(LevelSubjectSummary.CycleEnum.fromValue(summary.cycle()))
                .state(LevelSubjectState.fromValue(summary.state().name()))
                .subjectCount(summary.subjects())
                .missingCoefficients(summary.missing())
                .coefficientTotal(Coefficients.text(summary.total()));
    }

    static UsualSubjects toDto(LevelSubjectService.Usual usual) {
        return new UsualSubjects()
                .level(level(usual.level()))
                .checked(usual.checked())
                .coefficientTotal(usual.checked() ? Coefficients.text(usual.total()) : null)
                .subjects(usual.lines().stream()
                        .map(line -> new UsualSubjectLine()
                                .names(names(line.nameFr(), line.nameAr()))
                                .coefficient(text(line.coefficient())))
                        .toList());
    }

    static LevelSubjects toDto(LevelSubjectService.Level view) {
        return new LevelSubjects()
                .level(level(view.level()))
                .version(view.level().getVersion())
                .academicYearLabel(view.year().getLabel())
                .open(view.open())
                .classNames(view.classNames())
                .state(LevelSubjectState.fromValue(view.summary().state().name()))
                .coefficientTotal(Coefficients.text(view.summary().total()))
                .subjects(view.subjects().stream()
                        .map(item -> new LevelSubject()
                                .id(item.line().getId())
                                .subjectId(item.subject().getId())
                                .names(names(
                                        item.subject().getNameFr(),
                                        item.subject().getNameAr()))
                                .counted(item.line().getCounted())
                                .coefficient(text(item.line().getCoefficient()))
                                .teacherCount(item.teachers()))
                        .toList());
    }

    private static SubjectNames names(String nameFr, String nameAr) {
        return new SubjectNames().nameFr(nameFr).nameAr(nameAr);
    }

    private static @Nullable String text(@Nullable BigDecimal coefficient) {
        return coefficient == null ? null : Coefficients.text(coefficient);
    }

    private static EnrollmentLevel level(OfferedLevel level) {
        return new EnrollmentLevel()
                .id(level.getId())
                .catalogLevelId(level.getCatalogLevelId())
                .labelFr(level.getLabelFr())
                .labelAr(level.getLabelAr())
                .shortCode(level.getShortCode());
    }
}
