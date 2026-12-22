package com.myschool.student.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import com.myschool.student.GuardianRelationship;
import com.myschool.student.PersonNames;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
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
 * A guardian record of a family (F-102 design 3.2): not an account. Names are stored cleaned
 * ({@link NameNormalizer}); the derived search/sort columns are recomputed whenever the names change
 * ({@link #setNames}, {@link #prePersist}). Phone E.164, unique per organization. PII (adult).
 */
@Entity
@Table(name = "guardian")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Guardian extends TenantAwareEntity {

    @Column(name = "family_id", nullable = false, updatable = false)
    private UUID familyId;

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

    @Enumerated(EnumType.STRING)
    @Column(name = "relationship", nullable = false, length = 20)
    private GuardianRelationship relationship;

    /** E.164 ({@code shared.text.PhoneNumbers}). */
    @Column(name = "phone", length = 16)
    private String phone;

    /** Another number of the same person (F-109), E.164, not unique. */
    @Column(name = "second_phone", length = 16)
    private String secondPhone;

    /** Lower case. */
    @Column(name = "email", length = 254)
    private String email;

    @Column(name = "is_primary", nullable = false)
    private boolean primary;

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

    @PrePersist
    void prePersist() {
        deriveNameColumns();
    }

    private void deriveNameColumns() {
        PersonNames names = getNames();
        this.searchText = NameNormalizer.searchText(names);
        this.sortKeyFr = NameNormalizer.sortKey(lastNameFr, firstNameFr);
        this.sortKeyAr = NameNormalizer.sortKey(lastNameAr, firstNameAr);
        this.nameNormVersion = (int) NameNormalizer.VERSION;
    }

    @Override
    public String toString() {
        return "Guardian[id=" + getId() + "]";
    }
}
