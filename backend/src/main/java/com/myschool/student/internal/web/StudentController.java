package com.myschool.student.internal.web;

import com.myschool.api.StudentsApi;
import com.myschool.api.model.EnrollmentFilter;
import com.myschool.api.model.Gender;
import com.myschool.api.model.HistoryEventPage;
import com.myschool.api.model.StudentArchiveRequest;
import com.myschool.api.model.StudentDeletion;
import com.myschool.api.model.StudentDetail;
import com.myschool.api.model.StudentEstablishmentChangeRequest;
import com.myschool.api.model.StudentMoveRequest;
import com.myschool.api.model.StudentPage;
import com.myschool.api.model.StudentStatusFilter;
import com.myschool.api.model.StudentUpdateRequest;
import com.myschool.api.model.VersionRequest;
import com.myschool.shared.web.PresentFieldsAdvice;
import com.myschool.student.internal.service.HistoryService;
import com.myschool.student.internal.service.StudentSearchService;
import com.myschool.student.internal.service.StudentSearchService.EnrollmentCriteria;
import com.myschool.student.internal.service.StudentService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/students/**} (F-102 design 9.1). Record-scoped (ADR-0014 §1b): the services load every
 * record through the scoped loader; {@code @PreAuthorize} is the role gate ({@code x-roles}).
 */
@RestController
@RequiredArgsConstructor
class StudentController implements StudentsApi {

    static final int DEFAULT_PAGE_SIZE = 25;
    static final int DEFAULT_HISTORY_SIZE = 20;

    private final StudentService studentService;
    private final StudentSearchService searchService;
    private final HistoryService historyService;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<StudentPage> listStudents(
            String q,
            StudentStatusFilter status,
            UUID establishment,
            Gender gender,
            Integer ageMin,
            Integer ageMax,
            Boolean incomplete,
            UUID academicYear,
            UUID catalogLevel,
            UUID offeredLevel,
            UUID schoolClass,
            EnrollmentFilter enrollment,
            Integer page,
            Integer size,
            String sort) {
        return ResponseEntity.ok(searchService.listStudents(
                q,
                status,
                establishment,
                gender,
                ageMin,
                ageMax,
                Boolean.TRUE.equals(incomplete),
                new EnrollmentCriteria(academicYear, catalogLevel, offeredLevel, schoolClass, enrollment),
                page == null ? 0 : page,
                size == null ? DEFAULT_PAGE_SIZE : size,
                sort));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<StudentDetail> getStudent(UUID studentId) {
        return ResponseEntity.ok(studentService.get(studentId));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentDetail> updateStudent(UUID studentId, StudentUpdateRequest request) {
        return ResponseEntity.ok(studentService.update(studentId, request, PresentFieldsAdvice.present()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDeletion> deleteStudent(UUID studentId, Long version) {
        return ResponseEntity.ok(studentService.delete(studentId, version));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentDetail> archiveStudent(UUID studentId, StudentArchiveRequest request) {
        return ResponseEntity.ok(studentService.archive(studentId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDetail> restoreStudent(UUID studentId, VersionRequest request) {
        return ResponseEntity.ok(studentService.restore(studentId, request.getVersion()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDetail> moveStudentToFamily(UUID studentId, StudentMoveRequest request) {
        return ResponseEntity.ok(studentService.moveToFamily(studentId, request));
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<StudentDetail> changeStudentEstablishment(
            UUID studentId, StudentEstablishmentChangeRequest request) {
        return ResponseEntity.ok(studentService.changeEstablishment(studentId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<HistoryEventPage> listStudentHistory(UUID studentId, Integer page, Integer size) {
        return ResponseEntity.ok(historyService.forStudent(
                studentId, page == null ? 0 : page, size == null ? DEFAULT_HISTORY_SIZE : size));
    }
}
