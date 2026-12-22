package com.myschool.student.internal.service;

import com.myschool.api.model.CurrentEnrollment;
import com.myschool.api.model.DocumentGap;
import com.myschool.api.model.DuplicateStudent;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.RelatedStudent;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.Guardian;
import com.myschool.student.internal.domain.Student;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * The one place where a student next to a visible record is projected (F-102 design 2, AC-28, design Q5):
 * a student outside the caller's read scope shows its names and establishment only ({@code inScope =
 * false}; no id, matricule, status, birth date). Also the computed {@code documentGaps} (AC-6).
 */
final class StudentProjection {

    private StudentProjection() {}

    /** Sibling, family child or lookup child. */
    static RelatedStudent related(
            Student student,
            EstablishmentScope readScope,
            Map<UUID, EstablishmentRef> refs,
            Map<UUID, CurrentEnrollment> enrollments) {
        PersonNames names = student.getNames();
        RelatedStudent related = new RelatedStudent()
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr())
                .establishment(establishment(student.getEstablishmentId(), refs));
        if (readScope.includes(student.getEstablishmentId())) {
            return related.inScope(true)
                    .id(student.getId())
                    .matricule(student.getMatricule())
                    .status(com.myschool.api.model.StudentStatus.fromValue(
                            student.getStatus().name()))
                    .currentEnrollment(enrollments.get(student.getId()));
        }
        return related.inScope(false);
    }

    /** A possible duplicate of a new student (AC-10). */
    static DuplicateStudent duplicate(Student student, EstablishmentScope readScope, Map<UUID, EstablishmentRef> refs) {
        PersonNames names = student.getNames();
        DuplicateStudent duplicate = new DuplicateStudent()
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr())
                .establishment(establishment(student.getEstablishmentId(), refs));
        if (readScope.includes(student.getEstablishmentId())) {
            return duplicate
                    .inScope(true)
                    .id(student.getId())
                    .matricule(student.getMatricule())
                    .birthDate(student.getBirthDate());
        }
        return duplicate.inScope(false);
    }

    static EstablishmentRef establishment(UUID establishmentId, Map<UUID, EstablishmentRef> refs) {
        EstablishmentRef ref = refs.get(establishmentId);
        return ref != null ? ref : new EstablishmentRef().id(establishmentId).nameFr("");
    }

    /** {@code primaryPhone}: of the family's main guardian (F-109). */
    static List<DocumentGap> gaps(Student student, @Nullable String primaryPhone) {
        List<DocumentGap> gaps = nameGaps(student.getNames());
        if (student.getBirthDate() == null) {
            gaps.add(DocumentGap.BIRTH_DATE);
        }
        if (student.getGender() == null) {
            gaps.add(DocumentGap.GENDER);
        }
        if (primaryPhone == null) {
            gaps.add(DocumentGap.PHONE);
        }
        return gaps;
    }

    static List<DocumentGap> gaps(Guardian guardian) {
        List<DocumentGap> gaps = nameGaps(guardian.getNames());
        if (guardian.isPrimary() && guardian.getPhone() == null) {
            gaps.add(DocumentGap.PHONE);
        }
        return gaps;
    }

    static List<DocumentGap> nameGaps(PersonNames names) {
        List<DocumentGap> gaps = new ArrayList<>();
        if (!names.hasFrench()) {
            gaps.add(DocumentGap.NAME_FR);
        }
        if (!names.hasArabic()) {
            gaps.add(DocumentGap.NAME_AR);
        }
        return gaps;
    }
}
