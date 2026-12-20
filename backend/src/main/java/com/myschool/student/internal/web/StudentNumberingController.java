package com.myschool.student.internal.web;

import com.myschool.api.StudentNumberingApi;
import com.myschool.api.model.StudentNumbering;
import com.myschool.api.model.StudentNumberingUpdateRequest;
import com.myschool.student.internal.service.StudentNumberingService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** {@code /api/v1/student-numbering} (F-102 AC-27): tenant singleton like {@code /organization}. */
@RestController
@RequiredArgsConstructor
class StudentNumberingController implements StudentNumberingApi {

    private final StudentNumberingService service;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentNumbering> getStudentNumbering() {
        return ResponseEntity.ok(service.get());
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<StudentNumbering> updateStudentNumbering(StudentNumberingUpdateRequest request) {
        return ResponseEntity.ok(service.update(request));
    }
}
