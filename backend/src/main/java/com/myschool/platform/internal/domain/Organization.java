package com.myschool.platform.internal.domain;

import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.domain.AuditedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Organization = tenant (ADR-0005). Platform-owned: no {@code tenant_id}, no RLS; its id is the
 * tenant id everywhere. Written only by platform code (F-004). PII: {@code phone}, {@code email}
 * (never logged or audited).
 */
@Entity
@Table(name = "organization")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Organization extends AuditedEntity {

    @Column(name = "slug", nullable = false, length = 63)
    private String slug;

    @Column(name = "legal_name_fr", nullable = false, length = 200)
    private String legalNameFr;

    @Column(name = "legal_name_ar", length = 200)
    private String legalNameAr;

    /** Matricule fiscal, uppercase; format checked from F-105. */
    @Column(name = "tax_id", length = 20)
    private String taxId;

    /** E.164. */
    @Column(name = "phone", nullable = false, length = 16)
    private String phone;

    /** Lowercase. */
    @Column(name = "email", length = 320)
    private String email;

    @Column(name = "address_fr", length = 300)
    private String addressFr;

    @Column(name = "address_ar", length = 300)
    private String addressAr;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private OrganizationStatus status;

    @Column(name = "status_changed_at", nullable = false)
    private Instant statusChangedAt;

    @Column(name = "plan_max_students", nullable = false)
    private Integer planMaxStudents;

    @Column(name = "plan_expires_on", nullable = false)
    private LocalDate planExpiresOn;
}
