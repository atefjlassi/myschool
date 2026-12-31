package com.myschool.teaching.internal.web;

import com.myschool.api.TeachersApi;
import com.myschool.api.model.ClassTeacherList;
import com.myschool.api.model.MyClass;
import com.myschool.api.model.MyClasses;
import com.myschool.api.model.TeacherClasses;
import com.myschool.api.model.TeacherClassesRequest;
import com.myschool.teaching.internal.service.MyClassesService;
import com.myschool.teaching.internal.service.TeacherClassService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * F-111: the classes of a teacher, for the school (establishment-scoped), and "Mes classes", the only operations open
 * to a {@code TEACHER}.
 */
@RestController
@RequiredArgsConstructor
class TeacherController implements TeachersApi {

    private final TeacherClassService teacherClassService;
    private final MyClassesService myClassesService;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<TeacherClasses> listTeacherClasses(UUID establishmentId, UUID userId) {
        return ResponseEntity.ok(teacherClassService.list(establishmentId, userId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<TeacherClasses> addTeacherClasses(
            UUID establishmentId, UUID userId, TeacherClassesRequest request) {
        return ResponseEntity.ok(teacherClassService.add(establishmentId, userId, request.getSchoolClassIds()));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<TeacherClasses> removeTeacherClass(UUID establishmentId, UUID userId, UUID schoolClassId) {
        return ResponseEntity.ok(teacherClassService.remove(establishmentId, userId, schoolClassId));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT')")
    public ResponseEntity<ClassTeacherList> listClassTeachers(
            UUID establishmentId, UUID academicYearId, UUID schoolClassId) {
        return ResponseEntity.ok(teacherClassService.teachersOf(establishmentId, academicYearId, schoolClassId));
    }

    @Override
    @PreAuthorize("hasRole('TEACHER')")
    public ResponseEntity<MyClasses> getMyClasses() {
        return ResponseEntity.ok(myClassesService.myClasses());
    }

    @Override
    @PreAuthorize("hasRole('TEACHER')")
    public ResponseEntity<MyClass> getMyClass(UUID schoolClassId) {
        return ResponseEntity.ok(myClassesService.myClass(schoolClassId));
    }
}
