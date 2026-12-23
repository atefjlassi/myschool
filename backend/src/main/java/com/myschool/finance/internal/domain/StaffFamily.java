package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** The family of a staff member, marked by OWNER or DIRECTOR (F-104 AC-27). Not a link to a staff account. */
@Entity
@Table(name = "staff_family")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class StaffFamily extends TenantAwareEntity {

    @Column(name = "family_id", nullable = false, updatable = false)
    private UUID familyId;

    @Column(name = "from_month", nullable = false, updatable = false)
    private LocalDate fromMonth;

    /** Null = marked today. */
    @Column(name = "to_month")
    private LocalDate toMonth;
}
