package com.myschool.platform.internal.domain;

import com.myschool.platform.OrganizationStatus;
import com.myschool.shared.domain.AuditedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Organization = tenant (ADR-0005). Platform-owned: no {@code tenant_id}, no RLS; its id is the
 * tenant id everywhere. Written only by platform code (F-004).
 */
@Entity
@Table(name = "organization")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Organization extends AuditedEntity {

    @Column(name = "legal_name_fr", nullable = false, length = 200)
    private String legalNameFr;

    @Column(name = "legal_name_ar", length = 200)
    private String legalNameAr;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private OrganizationStatus status;
}
