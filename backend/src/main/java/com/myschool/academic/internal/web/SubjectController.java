package com.myschool.academic.internal.web;

import com.myschool.academic.internal.service.LevelSubjectService;
import com.myschool.academic.internal.service.LevelSubjectService.Item;
import com.myschool.academic.internal.service.SubjectService;
import com.myschool.api.SubjectsApi;
import com.myschool.api.model.FillSubjectsRequest;
import com.myschool.api.model.LevelSubjectOverview;
import com.myschool.api.model.LevelSubjects;
import com.myschool.api.model.LevelSubjectsRequest;
import com.myschool.api.model.Subject;
import com.myschool.api.model.SubjectList;
import com.myschool.api.model.SubjectRequest;
import com.myschool.api.model.SubjectUpdateRequest;
import com.myschool.api.model.UsualSubjectList;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Subjects of a school and their coefficients in each level (F-201, ADR-0014 scope, ADR-0031). */
@RestController
@RequiredArgsConstructor
class SubjectController implements SubjectsApi {

    private final SubjectService subjectService;
    private final LevelSubjectService levelSubjectService;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<SubjectList> listSubjects(UUID establishmentId) {
        return ResponseEntity.ok(new SubjectList()
                .content(subjectService.list(establishmentId).stream()
                        .map(SubjectWebMapper::toDto)
                        .toList()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Subject> createSubject(UUID establishmentId, SubjectRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(SubjectWebMapper.toDto(
                        subjectService.create(establishmentId, request.getNameFr(), request.getNameAr())));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Subject> updateSubject(UUID establishmentId, UUID subjectId, SubjectUpdateRequest request) {
        return ResponseEntity.ok(SubjectWebMapper.toDto(subjectService.rename(
                establishmentId, subjectId, request.getVersion(), request.getNameFr(), request.getNameAr())));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<LevelSubjectOverview> getLevelSubjectOverview(UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(SubjectWebMapper.toDto(levelSubjectService.overview(establishmentId, academicYearId)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<UsualSubjectList> previewUsualSubjects(UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(new UsualSubjectList()
                .content(levelSubjectService.usual(establishmentId, academicYearId).stream()
                        .map(SubjectWebMapper::toDto)
                        .toList()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<LevelSubjectOverview> fillUsualSubjects(
            UUID establishmentId, UUID academicYearId, FillSubjectsRequest request) {
        return ResponseEntity.ok(SubjectWebMapper.toDto(
                levelSubjectService.fill(establishmentId, academicYearId, List.copyOf(request.getOfferedLevelIds()))));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<LevelSubjects> getLevelSubjects(
            UUID establishmentId, UUID academicYearId, UUID offeredLevelId) {
        return ResponseEntity.ok(
                SubjectWebMapper.toDto(levelSubjectService.level(establishmentId, academicYearId, offeredLevelId)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<LevelSubjects> setLevelSubjects(
            UUID establishmentId, UUID academicYearId, UUID offeredLevelId, LevelSubjectsRequest request) {
        List<Item> items = request.getSubjects().stream()
                .map(item -> new Item(
                        item.getSubjectId(),
                        Boolean.TRUE.equals(item.getCounted()),
                        item.getCoefficient() == null ? null : new BigDecimal(item.getCoefficient())))
                .toList();
        return ResponseEntity.ok(SubjectWebMapper.toDto(levelSubjectService.save(
                establishmentId,
                academicYearId,
                offeredLevelId,
                request.getVersion(),
                items,
                request.getConfirmedWithdrawals() == null ? List.of() : request.getConfirmedWithdrawals())));
    }
}
