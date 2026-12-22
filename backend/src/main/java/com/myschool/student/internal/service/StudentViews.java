package com.myschool.student.internal.service;

import com.myschool.api.model.CurrentEnrollment;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.FamilyDetail;
import com.myschool.api.model.StudentDetail;
import com.myschool.api.model.StudentFamily;
import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.platform.OrganizationApi;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentStatus;
import com.myschool.student.internal.domain.Family;
import com.myschool.student.internal.domain.FamilyRepository;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.GuardianRepository;
import com.myschool.student.internal.domain.Student;
import com.myschool.student.internal.domain.StudentRepository;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Builds the F-102 response bodies (design 9.2) inside the caller's transaction. */
@Component
@RequiredArgsConstructor
class StudentViews {

    private final StudentRepository studentRepository;
    private final FamilyRepository familyRepository;
    private final GuardianRepository guardianRepository;
    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess establishmentAccess;
    private final OrganizationApi organizationApi;
    private final EnrollmentViews enrollmentViews;
    private final TenantContext tenantContext;

    /** Establishments of the tenant as {@code EstablishmentRef}, by id (oldest first). */
    Map<UUID, EstablishmentRef> establishments() {
        Map<UUID, EstablishmentRef> refs = new LinkedHashMap<>();
        for (EstablishmentSummary summary : establishmentApi.findAll()) {
            refs.put(
                    summary.id(),
                    new EstablishmentRef()
                            .id(summary.id())
                            .nameFr(summary.nameFr())
                            .nameAr(summary.nameAr()));
        }
        return refs;
    }

    /** The caller for {@link StudentPermissions}; a non-open (suspended) organization is read-only. */
    StudentPermissions.Caller caller(int establishmentCount) {
        boolean readOnly = organizationApi
                .findStatus(tenantContext.requireTenant())
                .map(status -> !status.isOpen())
                .orElse(true);
        return new StudentPermissions.Caller(establishmentAccess.currentGrants(), readOnly, establishmentCount);
    }

    StudentDetail studentDetail(Student student) {
        Map<UUID, EstablishmentRef> refs = establishments();
        EstablishmentScope readScope = establishmentAccess.scope(StudentRoles.READ);
        List<Student> members = studentRepository.findByFamilyIdOrderByCreatedAtAscIdAsc(student.getFamilyId());
        Family family = familyRepository.findInTenant(student.getFamilyId()).orElseThrow();
        Map<UUID, CurrentEnrollment> enrollments =
                enrollmentViews.current(members.stream().map(Student::getId).toList());
        StudentFamily familyView = new StudentFamily()
                .id(family.getId())
                .version(family.getVersion())
                .addressText(family.getAddressText())
                .guardians(guardians(family.getId()))
                .siblings(members.stream()
                        .filter(sibling -> !sibling.getId().equals(student.getId()))
                        .map(sibling -> StudentProjection.related(sibling, readScope, refs, enrollments))
                        .toList());
        PersonNames names = student.getNames();
        return new StudentDetail()
                .id(student.getId())
                .version(student.getVersion())
                .matricule(student.getMatricule())
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr())
                .birthDate(student.getBirthDate())
                .gender(
                        student.getGender() == null
                                ? null
                                : com.myschool.api.model.Gender.fromValue(
                                        student.getGender().name()))
                .notes(student.getNotes())
                .status(com.myschool.api.model.StudentStatus.fromValue(
                        student.getStatus().name()))
                .archivedOn(student.getArchivedOn())
                .archiveReason(
                        student.getArchiveReason() == null
                                ? null
                                : com.myschool.api.model.ArchiveReason.fromValue(
                                        student.getArchiveReason().name()))
                .establishment(StudentProjection.establishment(student.getEstablishmentId(), refs))
                .documentGaps(StudentProjection.gaps(student, primaryPhone(family.getId())))
                .currentEnrollment(enrollments.get(student.getId()))
                .family(familyView)
                .allowedActions(StudentPermissions.forStudent(
                        caller(refs.size()), student.getEstablishmentId(), student.getStatus()))
                .createdAt(offset(student.getCreatedAt()))
                .updatedAt(offset(student.getUpdatedAt()));
    }

    FamilyDetail familyDetail(Family family) {
        Map<UUID, EstablishmentRef> refs = establishments();
        EstablishmentScope readScope = establishmentAccess.scope(StudentRoles.READ);
        List<Student> children = studentRepository.findByFamilyIdOrderByCreatedAtAscIdAsc(family.getId());
        Map<UUID, CurrentEnrollment> enrollments =
                enrollmentViews.current(children.stream().map(Student::getId).toList());
        return new FamilyDetail()
                .id(family.getId())
                .version(family.getVersion())
                .addressText(family.getAddressText())
                .guardians(guardians(family.getId()))
                .children(children.stream()
                        .map(child -> StudentProjection.related(child, readScope, refs, enrollments))
                        .toList())
                .activeStudentCount((int) children.stream()
                        .filter(child -> child.getStatus() == StudentStatus.ACTIVE)
                        .count())
                .studentCount(children.size())
                .allowedActions(StudentPermissions.forFamily(
                        caller(refs.size()),
                        children.stream().map(Student::getEstablishmentId).toList()));
    }

    List<com.myschool.api.model.Guardian> guardians(UUID familyId) {
        return guardianRepository.findByFamilyIdOrderByPrimaryDescCreatedAtAscIdAsc(familyId).stream()
                .map(StudentViews::guardian)
                .toList();
    }

    private @Nullable String primaryPhone(UUID familyId) {
        return guardianRepository.findByFamilyIdOrderByPrimaryDescCreatedAtAscIdAsc(familyId).stream()
                .filter(Guardian::isPrimary)
                .findFirst()
                .map(Guardian::getPhone)
                .orElse(null);
    }

    static com.myschool.api.model.Guardian guardian(Guardian guardian) {
        PersonNames names = guardian.getNames();
        return new com.myschool.api.model.Guardian()
                .id(guardian.getId())
                .version(guardian.getVersion())
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr())
                .relationship(com.myschool.api.model.GuardianRelationship.fromValue(
                        guardian.getRelationship().name()))
                .phone(guardian.getPhone())
                .secondPhone(guardian.getSecondPhone())
                .email(guardian.getEmail())
                .primary(guardian.isPrimary())
                .documentGaps(StudentProjection.gaps(guardian));
    }

    static @Nullable OffsetDateTime offset(@Nullable Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }
}
