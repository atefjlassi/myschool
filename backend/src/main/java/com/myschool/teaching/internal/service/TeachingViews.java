package com.myschool.teaching.internal.service;

import com.myschool.academic.LevelSubjectRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.EnrollmentLevel;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.Gender;
import com.myschool.api.model.MyPupil;
import com.myschool.api.model.PersonNames;
import com.myschool.api.model.SubjectNames;
import com.myschool.identity.TeacherAccesses.Contact;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.student.ClassPupil;
import java.math.BigDecimal;
import java.text.Collator;
import java.util.Comparator;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Parts of the answers of F-111 and F-201. */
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

    static SubjectNames subjectNames(LevelSubjectRef subject) {
        return new SubjectNames().nameFr(subject.nameFr()).nameAr(subject.nameAr());
    }

    static @Nullable String coefficient(LevelSubjectRef subject) {
        BigDecimal value = subject.coefficient();
        return value == null ? null : value.stripTrailingZeros().toPlainString();
    }

    /** By the name shown on the screen: the e-mail when no name was typed. */
    static Comparator<Map.Entry<UUID, Contact>> byName() {
        Collator french = Collator.getInstance(Locale.FRENCH);
        return Comparator.comparing(entry -> shownName(entry.getValue()), french);
    }

    private static String shownName(Contact contact) {
        String name = contact.displayName() == null ? contact.email() : contact.displayName();
        return name == null ? "" : name;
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
