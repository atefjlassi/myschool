package com.myschool.student.internal.web;

import com.myschool.api.StudentNumberingApi;
import com.myschool.api.model.StudentNumbering;
import com.myschool.api.model.StudentNumberingUpdateRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/student-numbering} (F-102 AC-27): tenant singleton like {@code /organization}.
 *
 * <p><b>Checkpoint A stub</b>: answers {@code 501} after the role gate; checkpoint B implements it.
 */
@RestController
@RequiredArgsConstructor
class StudentNumberingController implements StudentNumberingApi {

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentNumbering> getStudentNumbering() {
        throw NotImplementedYet.problem();
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<StudentNumbering> updateStudentNumbering(
            StudentNumberingUpdateRequest studentNumberingUpdateRequest) {
        throw NotImplementedYet.problem();
    }
}
