package com.myschool.student.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import com.myschool.student.ArchiveReason;
import com.myschool.student.Gender;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * A student (F-102 design 3.3). {@code establishmentId} is where the file is kept and scopes
 * DIRECTOR/SECRETARY/ACCOUNTANT access (ADR-0014 §1b). Names are stored cleaned; duplicate, search and sort
 * keys are derived ({@link NameNormalizer}). Every column except ids, status and archive data is personal
 * data of a minor: never logged, never audited.
 */
@Entity
@Table(name = "student")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Student extends TenantAwareEntity {

    @Column(name = "family_id", nullable = false)
    private UUID familyId;

    @Column(name = "establishment_id", nullable = false)
    private UUID establishmentId;

    /** As typed (case kept); unique per organization case-insensitively, never reissued. */
    @Column(name = "matricule", nullable = false, length = 20)
    private String matricule;

    @Setter(AccessLevel.NONE)
    @Column(name = "last_name_fr", length = 100)
    private String lastNameFr;

    @Setter(AccessLevel.NONE)
    @Column(name = "first_name_fr", length = 100)
    private String firstNameFr;

    @Setter(AccessLevel.NONE)
    @Column(name = "last_name_ar", length = 100)
    private String lastNameAr;

    @Setter(AccessLevel.NONE)
    @Column(name = "first_name_ar", length = 100)
    private String firstNameAr;

    @Column(name = "birth_date")
    private LocalDate birthDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "gender", length = 6)
    private Gender gender;

    /** At most 500 characters, no medical data (rule 5). */
    @Column(name = "notes", length = 500)
    private String notes;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 10)
    private StudentStatus status = StudentStatus.ACTIVE;

    /** The import that created it (F-109), for its undo. */
    @Column(name = "import_id", updatable = false)
    private UUID importId;

    @Column(name = "archived_on")
    private LocalDate archivedOn;

    @Enumerated(EnumType.STRING)
    @Column(name = "archive_reason", length = 12)
    private ArchiveReason archiveReason;

    @Setter(AccessLevel.NONE)
    @Column(name = "name_key_fr", length = 200)
    private String nameKeyFr;

    @Setter(AccessLevel.NONE)
    @Column(name = "name_key_ar", length = 200)
    private String nameKeyAr;

    @Setter(AccessLevel.NONE)
    @Column(name = "search_text", nullable = false, length = 600)
    private String searchText;

    @Setter(AccessLevel.NONE)
    @Column(name = "sort_key_fr", length = 210)
    private String sortKeyFr;

    @Setter(AccessLevel.NONE)
    @Column(name = "sort_key_ar", length = 210)
    private String sortKeyAr;

    @Setter(AccessLevel.NONE)
    @JdbcTypeCode(SqlTypes.SMALLINT)
    @Column(name = "name_norm_version", nullable = false)
    private Integer nameNormVersion;

    public PersonNames getNames() {
        return new PersonNames(lastNameFr, firstNameFr, lastNameAr, firstNameAr);
    }

    /** Sets the four names (already cleaned and validated) and recomputes the derived columns. */
    public void setNames(PersonNames names) {
        this.lastNameFr = names.lastNameFr();
        this.firstNameFr = names.firstNameFr();
        this.lastNameAr = names.lastNameAr();
        this.firstNameAr = names.firstNameAr();
        deriveNameColumns();
    }

    /** AC-22: archive with a date and a reason (state checks are the service's). */
    public void archive(LocalDate on, ArchiveReason reason) {
        this.status = StudentStatus.ARCHIVED;
        this.archivedOn = on;
        this.archiveReason = reason;
    }

    /** AC-22: back to active; archive date and reason cleared. */
    public void restore() {
        this.status = StudentStatus.ACTIVE;
        this.archivedOn = null;
        this.archiveReason = null;
    }

    @PrePersist
    void prePersist() {
        deriveNameColumns();
    }

    private void deriveNameColumns() {
        PersonNames names = getNames();
        this.nameKeyFr = NameNormalizer.nameKey(lastNameFr, firstNameFr);
        this.nameKeyAr = NameNormalizer.nameKey(lastNameAr, firstNameAr);
        this.searchText = NameNormalizer.searchText(names);
        this.sortKeyFr = NameNormalizer.sortKey(lastNameFr, firstNameFr);
        this.sortKeyAr = NameNormalizer.sortKey(lastNameAr, firstNameAr);
        this.nameNormVersion = (int) NameNormalizer.VERSION;
    }

    @Override
    public String toString() {
        return "Student[id=" + getId() + "]";
    }
}
