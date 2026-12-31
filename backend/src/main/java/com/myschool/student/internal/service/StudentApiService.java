package com.myschool.student.internal.service;

import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.text.PhoneNumbers;
import com.myschool.student.ClassPupil;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilyGuardian;
import com.myschool.student.FamilyMember;
import com.myschool.student.FamilyRef;
import com.myschool.student.FamilySearchPage;
import com.myschool.student.GuardianRef;
import com.myschool.student.LevelPeriod;
import com.myschool.student.PeopleSearchResult;
import com.myschool.student.RunningEnrollment;
import com.myschool.student.StudentApi;
import com.myschool.student.StudentRef;
import com.myschool.student.VisibleStudent;
import com.myschool.student.internal.domain.Enrollment;
import com.myschool.student.internal.domain.EnrollmentPlacement;
import com.myschool.student.internal.domain.EnrollmentPlacementRepository;
import com.myschool.student.internal.domain.EnrollmentRepository;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.NameNormalizer;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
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
    private final EnrollmentRepository enrollmentRepository;
    private final EnrollmentPlacementRepository placementRepository;
    private final StudentAccess access;
    private final PayerDirectory payers;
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
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockStudentsForUpdate(Collection<UUID> studentIds) {
        studentRepository.lockAllByIdIn(studentIds);
    }

    @Override
    public List<EnrolledStudent> enrolledInYear(UUID academicYearId) {
        return enrollmentRepository.findWithLastPlacement(academicYearId, null).stream()
                .map(StudentApiService::enrolled)
                .toList();
    }

    @Override
    public Optional<EnrolledStudent> findEnrolled(UUID studentId, UUID academicYearId) {
        return enrollmentRepository.findWithLastPlacement(academicYearId, studentId).stream()
                .map(StudentApiService::enrolled)
                .findFirst();
    }

    @Override
    public List<EnrolledStudent> findEnrolled(Collection<UUID> studentIds, UUID academicYearId) {
        return studentIds.isEmpty()
                ? List.of()
                : enrollmentRepository.findWithLastPlacementOf(academicYearId, studentIds).stream()
                        .map(StudentApiService::enrolled)
                        .toList();
    }

    @Override
    public List<LevelPeriod> levelsOf(UUID studentId, UUID academicYearId) {
        return enrollmentRepository.findByStudentIdAndAcademicYearId(studentId, academicYearId).stream()
                .flatMap(enrollment ->
                        placementRepository.findByEnrollmentIdOrderByFromDateDesc(enrollment.getId()).stream())
                .map(placement ->
                        new LevelPeriod(placement.getOfferedLevelId(), placement.getFromDate(), placement.getToDate()))
                .sorted(Comparator.comparing(LevelPeriod::from))
                .toList();
    }

    @Override
    public List<FamilyMember> familyMembersOf(Collection<UUID> studentIds) {
        Set<UUID> families = studentRepository.findAllById(studentIds).stream()
                .map(Student::getFamilyId)
                .collect(Collectors.toSet());
        return families.isEmpty()
                ? List.of()
                : studentRepository.findByFamilyIdIn(families).stream()
                        .map(s -> new FamilyMember(s.getId(), s.getFamilyId(), s.getCreatedAt(), s.getMatricule()))
                        .toList();
    }

    @Override
    public Optional<List<VisibleStudent>> visibleFamily(UUID familyId) {
        EstablishmentScope scope = access.readScope();
        return access.findFamily(familyId, scope)
                .map(family -> studentRepository.findByFamilyIdOrderByCreatedAtAscIdAsc(familyId).stream()
                        .map(s -> new VisibleStudent(toRef(s), scope.includes(s.getEstablishmentId())))
                        .toList());
    }

    private static EnrolledStudent enrolled(Object[] row) {
        Enrollment enrollment = (Enrollment) row[0];
        EnrollmentPlacement placement = (EnrollmentPlacement) row[1];
        Student student = (Student) row[2];
        return new EnrolledStudent(
                student.getId(),
                student.getFamilyId(),
                student.getNames(),
                student.getMatricule(),
                student.getCreatedAt(),
                enrollment.getEstablishmentId(),
                placement.getOfferedLevelId(),
                placement.getSchoolClassId(),
                enrollment.getEnrolledOn(),
                placement.getFromDate(),
                enrollment.getEndedOn());
    }

    @Override
    public List<FamilyChild> childrenOf(Collection<UUID> familyIds) {
        return payers.childrenOf(familyIds);
    }

    @Override
    public List<FamilyChild> children(Collection<UUID> studentIds) {
        return payers.children(studentIds);
    }

    @Override
    public List<FamilyGuardian> guardiansOf(Collection<UUID> familyIds) {
        return payers.guardiansOf(familyIds);
    }

    @Override
    public Map<UUID, String> primaryPhones(Collection<UUID> familyIds) {
        return payers.primaryPhones(familyIds);
    }

    @Override
    public Set<UUID> archived(Collection<UUID> studentIds) {
        return payers.archived(studentIds);
    }

    @Override
    public List<RunningEnrollment> runningEnrollments(Collection<UUID> studentIds) {
        return payers.runningEnrollments(studentIds);
    }

    @Override
    public Set<UUID> visibleFamilies(Collection<UUID> familyIds) {
        return payers.visibleFamilies(familyIds);
    }

    @Override
    public FamilySearchPage searchFamilies(
            String q,
            UUID establishmentId,
            Collection<UUID> studentIds,
            Collection<UUID> familyIds,
            int page,
            int size) {
        return payers.searchFamilies(q, establishmentId, studentIds, familyIds, page, size);
    }

    @Override
    public PeopleSearchResult searchPeople(String q) {
        return payers.searchPeople(q);
    }

    @Override
    public List<ClassPupil> pupilsOfClass(UUID schoolClassId) {
        return placementRepository.findActiveInClass(schoolClassId).stream()
                .map(student -> new ClassPupil(student.getNames(), student.getMatricule(), student.getGender()))
                .toList();
    }

    @Override
    public Map<UUID, Long> pupilCounts(Collection<UUID> schoolClassIds) {
        return schoolClassIds.isEmpty()
                ? Map.of()
                : placementRepository.countActiveInClasses(schoolClassIds).stream()
                        .collect(Collectors.toMap(row -> (UUID) row[0], row -> (Long) row[1]));
    }

    @Override
    public String foldName(String name) {
        return NameNormalizer.fold(name);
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
