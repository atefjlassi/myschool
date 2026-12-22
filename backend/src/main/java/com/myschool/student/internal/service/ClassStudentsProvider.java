package com.myschool.student.internal.service;

import com.myschool.academic.ClassStudents;
import com.myschool.student.internal.domain.EnrollmentPlacementRepository;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** F-103 AC-17: implementation of academic's {@link ClassStudents} SPI. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class ClassStudentsProvider implements ClassStudents {

    private final EnrollmentPlacementRepository placementRepository;

    @Override
    public long activeInClass(UUID schoolClassId) {
        return placementRepository.countActiveInClass(schoolClassId);
    }

    @Override
    public long activeAtLevel(UUID offeredLevelId) {
        return placementRepository.countActiveAtLevel(offeredLevelId);
    }
}
