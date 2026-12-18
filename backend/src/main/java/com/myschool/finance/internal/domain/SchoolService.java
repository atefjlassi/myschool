package com.myschool.finance.internal.domain;

import com.myschool.finance.SchoolServiceType;
import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A service an establishment sells (cantine, transport…), priced per year in F-104 (F-101 design 3.6).
 * Named {@code SchoolService} to avoid Spring's {@code @Service}.
 */
@Entity
@Table(name = "school_service")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SchoolService extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 20)
    private SchoolServiceType type;

    @Column(name = "name_fr", nullable = false, length = 100)
    private String nameFr;

    @Column(name = "name_ar", length = 100)
    private String nameAr;

    @Builder.Default
    @Column(name = "active", nullable = false)
    private Boolean active = Boolean.TRUE;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;
}
