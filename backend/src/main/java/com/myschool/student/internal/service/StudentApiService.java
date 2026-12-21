package com.myschool.student.internal.service;

import com.myschool.shared.text.PhoneNumbers;
import com.myschool.student.FamilyRef;
import com.myschool.student.GuardianRef;
import com.myschool.student.StudentApi;
import com.myschool.student.StudentRef;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@link StudentApi} for other modules: current tenant only (Hibernate tenant filter + RLS), no
 * establishment scope (callers check it, F-102 design 1). Not used by the student endpoints, which load
 * through the scoped loaders (ADR-0014 §1b).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class StudentApiService implements StudentApi {

    private final StudentRepository studentRepository;
    private final FamilyRepository familyRepository;
    private final GuardianRepository guardianRepository;
    private final EntityManager entityManager;

    @Override
    public Optional<StudentRef> findStudent(UUID studentId) {
        return studentRepository.findById(studentId).map(StudentApiService::toRef);
    }

    @Override
    public Optional<FamilyRef> findFamily(UUID familyId) {
        return familyRepository.findById(familyId).flatMap(family -> {
            var guardians = guardianRepository.findByFamilyIdOrderByPrimaryDescCreatedAtAscIdAsc(familyId);
            return guardians.stream()
                    .filter(Guardian::isPrimary)
                    .findFirst()
                    .map(primary -> new FamilyRef(
                            familyId,
                            studentRepository.findByFamilyIdOrderByCreatedAtAscIdAsc(familyId).stream()
                                    .map(Student::getId)
                                    .toList(),
                            toRef(primary)));
        });
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean lockStudentForUpdate(UUID studentId) {
        return entityManager.find(Student.class, studentId, LockModeType.PESSIMISTIC_WRITE) != null;
    }

    @Override
    public Optional<String> normalizePhone(String raw) {
        return PhoneNumbers.normalize(raw);
    }

    private static StudentRef toRef(Student student) {
        return new StudentRef(
                student.getId(),
                student.getFamilyId(),
                student.getEstablishmentId(),
                student.getMatricule(),
                student.getNames(),
                student.getBirthDate(),
                student.getGender(),
                student.getStatus());
    }

    private static GuardianRef toRef(Guardian guardian) {
        return new GuardianRef(
                guardian.getId(),
                guardian.getNames(),
                guardian.getRelationship(),
                guardian.getPhone(),
                guardian.isPrimary());
    }
}
