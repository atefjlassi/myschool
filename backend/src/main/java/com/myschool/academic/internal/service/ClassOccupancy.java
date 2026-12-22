package com.myschool.academic.internal.service;

import com.myschool.academic.ClassStudents;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * F-103 AC-17: a class or level with active students is not deactivated. Call after the row was updated
 * (hence locked), so that no enrollment slips in between; the exception rolls the update back.
 */
@Component
@RequiredArgsConstructor
class ClassOccupancy {

    private final ObjectProvider<ClassStudents> classStudents;

    void requireEmptyClass(UUID schoolClassId) {
        refuse(classStudents.stream()
                .mapToLong(students -> students.activeInClass(schoolClassId))
                .sum());
    }

    void requireEmptyLevel(UUID offeredLevelId) {
        refuse(classStudents.stream()
                .mapToLong(students -> students.activeAtLevel(offeredLevelId))
                .sum());
    }

    private static void refuse(long students) {
        if (students > 0) {
            throw new ApiProblemException(
                    HttpStatus.CONFLICT,
                    ProblemCodes.CLASS_HAS_STUDENTS,
                    "Class or level with active students",
                    List.of(),
                    Map.of("studentCount", students));
        }
    }
}
