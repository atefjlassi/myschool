package com.myschool.teaching.internal.service;

import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.EnrollmentLevel;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.Gender;
import com.myschool.api.model.MyPupil;
import com.myschool.api.model.PersonNames;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.student.ClassPupil;

/** Parts of the answers of F-111. */
final class TeachingViews {

    private TeachingViews() {}

    static EnrollmentLevel level(OfferedLevelRef level) {
        return new EnrollmentLevel()
                .id(level.id())
                .catalogLevelId(level.catalogLevelId())
                .labelFr(level.labelFr())
                .labelAr(level.labelAr())
                .shortCode(level.shortCode());
    }

    static EstablishmentRef establishment(EstablishmentSummary school) {
        return new EstablishmentRef().id(school.id()).nameFr(school.nameFr()).nameAr(school.nameAr());
    }

    static MyPupil pupil(ClassPupil pupil) {
        return new MyPupil()
                .names(new PersonNames()
                        .lastNameFr(pupil.names().lastNameFr())
                        .firstNameFr(pupil.names().firstNameFr())
                        .lastNameAr(pupil.names().lastNameAr())
                        .firstNameAr(pupil.names().firstNameAr()))
                .matricule(pupil.matricule())
                .gender(
                        pupil.gender() == null
                                ? null
                                : Gender.fromValue(pupil.gender().name()));
    }
}
