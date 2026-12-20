package com.myschool.student.internal.web;

import com.myschool.api.StudentsApi;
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
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/students/**} (F-102 design 9.1). Record-scoped (ADR-0014 §1b): the scope is applied by the
 * service when loading the record; {@code @PreAuthorize} is the role gate ({@code x-roles}).
 *
 * <p><b>Checkpoint A stub</b>: every operation answers {@code 501} after its role gate; checkpoint B
 * implements them.
 */
@RestController
@RequiredArgsConstructor
class StudentController implements StudentsApi {

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<StudentPage> listStudents(
            String q, StudentStatusFilter status, UUID establishment, Integer page, Integer size, String sort) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<StudentDetail> getStudent(UUID studentId) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentDetail> updateStudent(UUID studentId, StudentUpdateRequest studentUpdateRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDeletion> deleteStudent(UUID studentId, Long version) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentDetail> archiveStudent(UUID studentId, StudentArchiveRequest studentArchiveRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDetail> restoreStudent(UUID studentId, VersionRequest versionRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentDetail> moveStudentToFamily(UUID studentId, StudentMoveRequest studentMoveRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<StudentDetail> changeStudentEstablishment(
            UUID studentId, StudentEstablishmentChangeRequest studentEstablishmentChangeRequest) {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<HistoryEventPage> listStudentHistory(UUID studentId, Integer page, Integer size) {
        throw NotImplementedYet.problem();
    }
}
