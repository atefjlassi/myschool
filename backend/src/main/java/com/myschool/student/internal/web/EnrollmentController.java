package com.myschool.student.internal.web;

import com.myschool.api.EnrollmentsApi;
import com.myschool.api.model.ClassOverview;
import com.myschool.api.model.ClassOverviewClass;
import com.myschool.api.model.ClassStudentsRequest;
import com.myschool.api.model.Enrollment;
import com.myschool.api.model.EnrollmentCreateRequest;
import com.myschool.api.model.EnrollmentList;
import com.myschool.api.model.PlacementChangeRequest;
import com.myschool.student.internal.service.EnrollmentService;
import com.myschool.student.internal.service.EnrollmentViews;
import java.net.URI;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * F-103: enrollments of a student (record-scoped, ADR-0014 §1b) and the classes of a school year
 * (establishment-scoped).
 */
@RestController
@RequiredArgsConstructor
class EnrollmentController implements EnrollmentsApi {

    private final EnrollmentService enrollmentService;
    private final EnrollmentViews enrollmentViews;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<EnrollmentList> listEnrollments(UUID studentId) {
        return ResponseEntity.ok(enrollmentService.list(studentId));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Enrollment> enrollStudent(UUID studentId, EnrollmentCreateRequest request) {
        Enrollment created = enrollmentService.enroll(studentId, request);
        return ResponseEntity.created(URI.create("/api/v1/students/" + studentId + "/enrollments/" + created.getId()))
                .body(created);
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Enrollment> changePlacement(
            UUID studentId, UUID enrollmentId, PlacementChangeRequest request) {
        return ResponseEntity.ok(enrollmentService.changePlacement(studentId, enrollmentId, request));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<Void> cancelEnrollment(UUID studentId, UUID enrollmentId, Long version) {
        enrollmentService.cancel(studentId, enrollmentId, version);
        return ResponseEntity.noContent().build();
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<ClassOverview> getClassOverview(UUID establishmentId, UUID academicYearId) {
        return ResponseEntity.ok(enrollmentViews.overview(establishmentId, academicYearId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<ClassOverviewClass> addStudentsToClass(
            UUID establishmentId, UUID academicYearId, UUID schoolClassId, ClassStudentsRequest request) {
        return ResponseEntity.ok(
                enrollmentService.addStudents(establishmentId, academicYearId, schoolClassId, request));
    }
}
