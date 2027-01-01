package com.myschool.teaching.internal.web;

import com.myschool.api.TeacherSubjectsApi;
import com.myschool.api.model.SubjectTeacherList;
import com.myschool.api.model.TeacherClasses;
import com.myschool.api.model.TeacherSubjectsRequest;
import com.myschool.teaching.internal.service.TeacherSubjectService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** F-201: what a teacher gives in their classes, and who gives a subject (establishment-scoped). */
@RestController
@RequiredArgsConstructor
class TeacherSubjectController implements TeacherSubjectsApi {

    private final TeacherSubjectService teacherSubjectService;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<SubjectTeacherList> listSubjectTeachers(
            UUID establishmentId, UUID academicYearId, UUID offeredLevelId, UUID levelSubjectId) {
        return ResponseEntity.ok(
                teacherSubjectService.teachersOf(establishmentId, academicYearId, offeredLevelId, levelSubjectId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<TeacherClasses> setTeacherSubjects(
            UUID establishmentId, UUID userId, TeacherSubjectsRequest request) {
        return ResponseEntity.ok(teacherSubjectService.set(
                establishmentId, userId, request.getSchoolClassIds(), request.getLevelSubjectIds()));
    }
}
