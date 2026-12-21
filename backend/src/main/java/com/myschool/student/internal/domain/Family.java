package com.myschool.student.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Organization-level billing account (F-102 design 3.1, ADR-0005). No name (shown as the primary
 * guardian's), no status (active = has an active student), no establishment. Its guardians (1-4, exactly
 * one primary) are checked at commit by the {@code student_family_invariants} constraint trigger.
 */
@Entity
@Table(name = "family")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Family extends TenantAwareEntity {

    /** Household address, free text, at most 300 characters. PII. */
    @Column(name = "address_text", length = 300)
    private String addressText;

    @Override
    public String toString() {
        return "Family[id=" + getId() + "]";
    }
}
