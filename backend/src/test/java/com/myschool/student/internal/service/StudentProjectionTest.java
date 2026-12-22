package com.myschool.student.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.api.model.DocumentGap;
import com.myschool.api.model.DuplicateStudent;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.RelatedStudent;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.Student;
import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** F-102 design 2, AC-28: out-of-scope students are names + establishment only. */
class StudentProjectionTest {

    private static final UUID E1 = UUID.randomUUID();
    private static final UUID E2 = UUID.randomUUID();
    private static final Map<UUID, EstablishmentRef> REFS = Map.of(
            E1,
            new EstablishmentRef().id(E1).nameFr("Alpha"),
            E2,
            new EstablishmentRef().id(E2).nameFr("Beta"));
    private static final EstablishmentScope SCOPE_E1 = new EstablishmentScope.Only(Set.of(E1));

    private static Student student(UUID establishment) {
        Student student = Student.builder()
                .familyId(UUID.randomUUID())
                .establishmentId(establishment)
                .matricule("00042")
                .birthDate(LocalDate.of(2016, 3, 14))
                .build();
        student.setId(UUID.randomUUID());
        student.setNames(new PersonNames("Testeur", "Enfant", null, null));
        return student;
    }

    @Test
    void related_outOfScope_namesAndEstablishmentOnly() {
        RelatedStudent related = StudentProjection.related(student(E2), SCOPE_E1, REFS, Map.of());

        assertThat(related.getInScope()).isFalse();
        assertThat(related.getId()).isNull();
        assertThat(related.getMatricule()).isNull();
        assertThat(related.getStatus()).isNull();
        assertThat(related.getLastNameFr()).isEqualTo("Testeur");
        assertThat(related.getEstablishment().getNameFr()).isEqualTo("Beta");
    }

    @Test
    void related_inScope_full() {
        Student student = student(E1);

        RelatedStudent related = StudentProjection.related(student, SCOPE_E1, REFS, Map.of());

        assertThat(related.getInScope()).isTrue();
        assertThat(related.getId()).isEqualTo(student.getId());
        assertThat(related.getMatricule()).isEqualTo("00042");
        assertThat(related.getStatus()).isNotNull();
    }

    @Test
    void duplicate_outOfScope_noBirthDateNoMatricule() {
        DuplicateStudent duplicate = StudentProjection.duplicate(student(E2), SCOPE_E1, REFS);

        assertThat(duplicate.getInScope()).isFalse();
        assertThat(duplicate.getBirthDate()).isNull();
        assertThat(duplicate.getMatricule()).isNull();
        assertThat(duplicate.getId()).isNull();
        assertThat(StudentProjection.duplicate(student(E1), EstablishmentScope.ALL, REFS)
                        .getBirthDate())
                .isEqualTo(LocalDate.of(2016, 3, 14));
    }

    @Test
    void gaps_missingArabicAndGender() {
        assertThat(StudentProjection.gaps(student(E1), "+21620000001"))
                .containsExactly(DocumentGap.NAME_AR, DocumentGap.GENDER);
    }
}
